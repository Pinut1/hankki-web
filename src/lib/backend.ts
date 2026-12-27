import "server-only";
import type { Menu, NewsInput, NewsPost } from "./types";

// 두 서버를 부르는 코드가 모두 여기 있다.
//  - Supabase(PostgREST): 소식. 방문자는 공개 anon 키, 사장님은 본인 토큰. 권한 판단은 DB의 RLS가 한다.
//  - 테이블오더 API: 메뉴와 체험 로그인. 메뉴 데이터를 이 프로젝트에 복사해 두지 않는다.

export class BackendError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}
/** 토큰이 없거나 끝났다 → 다시 로그인 */
export class AuthExpired extends Error {}

export const STORE_ID = "hankki";
const NEWS_COLUMNS = "id,slug,title_ko,body_ko,title_en,body_en,status,published_at,updated_at,version";

function required(name: string, value: string | undefined) {
  if (!value) throw new BackendError(`${name} is not set`, 500);
  return value.replace(/\/$/, "");
}
// process.env.이름 을 그대로 써야 Next.js가 어떤 값에 기대는지 알고 캐시를 나눈다
const supabaseUrl = () => required("SUPABASE_URL", process.env.SUPABASE_URL);
const anonKey = () => required("SUPABASE_ANON_KEY", process.env.SUPABASE_ANON_KEY);
const tableOrderUrl = () => required("TABLE_ORDER_URL", process.env.TABLE_ORDER_URL);

async function request(url: string, init: RequestInit): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
  } catch (e) {
    throw new BackendError(`unreachable: ${(e as Error).message}`, 503);
  }
  if (res.status === 401) throw new AuthExpired(); // 본문이 JSON이 아닐 수도 있어 먼저 본다
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    throw new BackendError("invalid JSON", 502);
  }
  if (!res.ok) {
    const { message, error, code } = (body ?? {}) as { message?: string; error?: string; code?: string };
    throw new BackendError(message ?? error ?? `HTTP ${res.status}`, res.status, code);
  }
  return body;
}

function db(path: string, token: string | null, init: { method?: string; body?: unknown; prefer?: string } = {}) {
  const key = anonKey();
  return request(`${supabaseUrl()}/rest/v1/${path}`, {
    method: init.method ?? "GET",
    headers: {
      apikey: key,
      authorization: `Bearer ${token ?? key}`,
      "content-type": "application/json",
      ...(init.prefer ? { prefer: init.prefer } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

const q = encodeURIComponent;

// ---------- 방문자 ----------
export async function fetchPublishedNews(): Promise<NewsPost[]> {
  return (await db(`news_posts?store_id=eq.${STORE_ID}&status=eq.published&select=${NEWS_COLUMNS}&order=published_at.desc,id.asc`, null)) as NewsPost[];
}

export async function fetchMenu(): Promise<Menu> {
  const menu = (await request(`${tableOrderUrl()}/api/menu`, {})) as Menu;
  if (!Array.isArray(menu?.items) || menu.items.length === 0) throw new BackendError("menu is empty", 502);
  return menu;
}

// ---------- 사장님 ----------
export async function demoLogin(): Promise<{ token: string; expiresIn: number }> {
  const s = (await request(`${tableOrderUrl()}/api/demo-login`, { method: "POST" })) as { access_token?: string; expires_in?: number };
  if (!s?.access_token) throw new BackendError("no token", 502);
  return { token: s.access_token, expiresIn: s.expires_in ?? 3600 };
}

/** 이 토큰의 주인이 한끼식당 사장님이면 매장 id, 아니면 null (RLS라 자기 행만 보인다) */
export async function fetchOwnerStore(token: string): Promise<string | null> {
  const rows = (await db(`owners?store_id=eq.${STORE_ID}&select=store_id`, token)) as { store_id: string }[];
  return rows[0]?.store_id ?? null;
}

export async function fetchAllNews(token: string, store: string): Promise<NewsPost[]> {
  return (await db(`news_posts?store_id=eq.${q(store)}&select=${NEWS_COLUMNS}&order=updated_at.desc,id.asc`, token)) as NewsPost[];
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function fetchNewsById(token: string, store: string, id: string): Promise<NewsPost | null> {
  if (!UUID.test(id)) return null;
  const rows = (await db(`news_posts?id=eq.${id}&store_id=eq.${q(store)}&select=${NEWS_COLUMNS}`, token)) as NewsPost[];
  return rows[0] ?? null;
}

export type SaveResult =
  | { kind: "saved"; post: NewsPost }
  | { kind: "slug_taken" }
  | { kind: "limit" }
  | { kind: "conflict" } // 다른 화면에서 먼저 고쳤다
  | { kind: "gone" };

export async function createNews(token: string, store: string, input: NewsInput): Promise<SaveResult> {
  try {
    const rows = (await db(`news_posts?select=${NEWS_COLUMNS}`, token, {
      method: "POST",
      body: { ...input, store_id: store },
      prefer: "return=representation",
    })) as NewsPost[];
    return { kind: "saved", post: rows[0] };
  } catch (e) {
    return knownSaveError(e);
  }
}

/** 내가 읽었던 version일 때만 고친다. 그사이 바뀌었으면 0행이 고쳐지고 conflict가 된다. */
export async function updateNews(token: string, store: string, id: string, version: number, input: NewsInput): Promise<SaveResult> {
  if (!UUID.test(id)) return { kind: "gone" };
  try {
    const rows = (await db(`news_posts?id=eq.${id}&store_id=eq.${q(store)}&version=eq.${version}&select=${NEWS_COLUMNS}`, token, {
      method: "PATCH",
      body: input,
      prefer: "return=representation",
    })) as NewsPost[];
    if (rows.length > 0) return { kind: "saved", post: rows[0] };
  } catch (e) {
    return knownSaveError(e);
  }
  return (await fetchNewsById(token, store, id)) ? { kind: "conflict" } : { kind: "gone" };
}

function knownSaveError(e: unknown): SaveResult {
  if (e instanceof BackendError && e.code === "23505") return { kind: "slug_taken" };
  if (e instanceof BackendError && e.message === "news_limit") return { kind: "limit" };
  throw e;
}

export async function deleteNews(token: string, store: string, id: string): Promise<void> {
  if (!UUID.test(id)) return;
  await db(`news_posts?id=eq.${id}&store_id=eq.${q(store)}`, token, { method: "DELETE", prefer: "return=minimal" });
}

export type SeedPost = NewsInput & { published_at: string | null };

export async function replaceNews(token: string, store: string, posts: SeedPost[]): Promise<number> {
  return (await db("rpc/replace_news", token, { method: "POST", body: { p_store_id: store, p_posts: posts } })) as number;
}

export async function patchMenuItem(token: string, id: string, patch: { price?: number; isSoldOut?: boolean }): Promise<void> {
  await request(`${tableOrderUrl()}/api/menu?id=${q(id)}`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(patch),
  });
}
