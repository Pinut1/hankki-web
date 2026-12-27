// 실제 PostgreSQL(PGlite) 위에서 우리 서버 코드(src/lib/backend.ts)와 db/001_news.sql을 같이 확인한다.
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { ANON_KEY, GUEST_TOKEN, OTHER_TOKEN, OWNER_TOKEN, startFakeBackend } from "../dev/fake-backend";
import * as api from "../src/lib/backend";
import { seedNews } from "../src/lib/seed-news";
import type { NewsInput } from "../src/lib/types";

let b: Awaited<ReturnType<typeof startFakeBackend>>;
beforeAll(async () => {
  b = await startFakeBackend();
  process.env.SUPABASE_URL = process.env.TABLE_ORDER_URL = b.url;
  process.env.SUPABASE_ANON_KEY = ANON_KEY;
});
afterAll(() => b.close());
beforeEach(() => b.seed());

const input = (over: Partial<NewsInput> = {}): NewsInput => ({
  slug: "hello", title_ko: "안녕하세요", body_ko: "내용", title_en: null, body_en: null, status: "draft", ...over,
});
const create = async (over: Partial<NewsInput> = {}) => {
  const r = await api.createNews(OWNER_TOKEN, "hankki", input(over));
  if (r.kind !== "saved") throw new Error(r.kind);
  return r.post;
};
const raw = (path: string, token: string, init: RequestInit = {}) =>
  fetch(`${b.url}/rest/v1/${path}`, { ...init, headers: { apikey: ANON_KEY, authorization: `Bearer ${token}`, prefer: "return=representation", ...init.headers } });

test("방문자에게는 공개한 글만 최신순으로 보인다", async () => {
  const slugs = (await api.fetchPublishedNews()).map((p) => p.slug);
  expect(slugs).toEqual(["new-year-hours", "qr-order", "winter-doenjang"]);
});

test("방문자가 필터를 빼고 직접 조회해도 작성 중인 글은 나오지 않는다", async () => {
  const rows = await (await raw("news_posts?select=slug,status", ANON_KEY)).json();
  expect(rows).toHaveLength(3);
  expect(rows.every((r: { status: string }) => r.status === "published")).toBe(true);
});

test("방문자는 글을 쓰거나 고치거나 지울 수 없다", async () => {
  const body = JSON.stringify({ store_id: "hankki", slug: "x", title_ko: "x", body_ko: "x" });
  expect((await raw("news_posts", ANON_KEY, { method: "POST", body })).status).toBe(401);
  expect((await raw("news_posts?slug=eq.qr-order", ANON_KEY, { method: "PATCH", body: '{"title_ko":"해킹"}' })).status).toBe(401);
  expect((await raw("news_posts?slug=eq.qr-order", ANON_KEY, { method: "DELETE" })).status).toBe(401);
});

test("다른 매장 사장님은 우리 글을 고치거나 지울 수 없고, 작성 중인 글도 못 본다", async () => {
  const mine = await create();
  expect(await api.fetchNewsById(OTHER_TOKEN, "hankki", mine.id)).toBeNull();
  expect(await api.updateNews(OTHER_TOKEN, "hankki", mine.id, 1, input({ title_ko: "해킹" }))).toEqual({ kind: "gone" });
  await api.deleteNews(OTHER_TOKEN, "hankki", mine.id);
  expect((await api.fetchNewsById(OWNER_TOKEN, "hankki", mine.id))?.title_ko).toBe("안녕하세요");
  await expect(api.createNews(OTHER_TOKEN, "hankki", input({ slug: "from-other" }))).rejects.toMatchObject({ status: 403 });
});

test("로그인했어도 사장님이 아니면 맡은 매장이 없다", async () => {
  expect(await api.fetchOwnerStore(OWNER_TOKEN)).toBe("hankki");
  expect(await api.fetchOwnerStore(GUEST_TOKEN)).toBeNull();
  expect(await api.fetchOwnerStore(OTHER_TOKEN)).toBeNull(); // 다른 매장 사장님도 이 관리 화면에는 못 들어온다
  await expect(api.fetchOwnerStore("expired")).rejects.toBeInstanceOf(api.AuthExpired);
});

test("version·매장·공개일은 요청으로 바꿀 수 없다", async () => {
  const post = await create();
  for (const bad of ['{"version":99}', '{"store_id":"other"}', '{"published_at":"2020-01-01"}']) {
    expect((await raw(`news_posts?id=eq.${post.id}`, OWNER_TOKEN, { method: "PATCH", body: bad })).status).toBe(403);
  }
});

test("두 화면에서 같은 글을 고치면 나중에 저장한 쪽은 conflict", async () => {
  const post = await create();
  const first = await api.updateNews(OWNER_TOKEN, "hankki", post.id, post.version, input({ title_ko: "첫 번째" }));
  const second = await api.updateNews(OWNER_TOKEN, "hankki", post.id, post.version, input({ title_ko: "두 번째" }));
  expect(first).toMatchObject({ kind: "saved", post: { version: 2 } });
  expect(second).toEqual({ kind: "conflict" });
  expect((await api.fetchNewsById(OWNER_TOKEN, "hankki", post.id))?.title_ko).toBe("첫 번째");
});

test("지운 글을 저장하면 gone", async () => {
  const post = await create();
  await api.deleteNews(OWNER_TOKEN, "hankki", post.id);
  expect(await api.updateNews(OWNER_TOKEN, "hankki", post.id, 1, input())).toEqual({ kind: "gone" });
});

test("공개하면 날짜가 붙고, 내렸다 다시 공개해도 처음 날짜를 유지한다", async () => {
  const draft = await create();
  expect(draft.published_at).toBeNull();
  const save = async (version: number, status: "draft" | "published") => {
    const r = await api.updateNews(OWNER_TOKEN, "hankki", draft.id, version, input({ status }));
    if (r.kind !== "saved") throw new Error(r.kind);
    return r.post;
  };
  const first = (await save(1, "published")).published_at;
  expect(first).not.toBeNull();
  await save(2, "draft");
  expect((await save(3, "published")).published_at).toBe(first);
});

test("같은 주소(slug)는 한 번만 쓸 수 있다", async () => {
  await create();
  expect(await api.createNews(OWNER_TOKEN, "hankki", input())).toEqual({ kind: "slug_taken" });
});

test("매장당 30개까지", async () => {
  for (let i = seedNews.length; i < 30; i++) await create({ slug: `n-${i}` });
  expect(await api.createNews(OWNER_TOKEN, "hankki", input({ slug: "one-more" }))).toEqual({ kind: "limit" });
});

test("되돌리기가 중간에 실패하면 원래 글이 그대로 남는다", async () => {
  await create({ slug: "keep-me" });
  const broken = [seedNews[0], { ...seedNews[1], title_ko: "" }];
  await expect(api.replaceNews(OWNER_TOKEN, "hankki", broken)).rejects.toMatchObject({ code: "23514" });
  expect((await api.fetchAllNews(OWNER_TOKEN, "hankki")).map((p) => p.slug)).toContain("keep-me");
});

test("다른 매장 사장님은 우리 소식을 되돌릴 수 없다", async () => {
  await expect(api.replaceNews(OTHER_TOKEN, "hankki", [])).rejects.toMatchObject({ status: 403 });
  expect(await api.fetchPublishedNews()).toHaveLength(3);
});

// ---------- Gemini 1차 검토에서 찾은 것 ----------
const post = (body: object) => raw("news_posts", OWNER_TOKEN, { method: "POST", body: JSON.stringify({ store_id: "hankki", slug: "direct", title_ko: "제목", body_ko: "내용", ...body }) });

test.each(["-infinity", "0100-01-01 00:00:00+00 BC", "1999-01-01"])("화면을 깨뜨리는 공개일 %s은 저장되지 않는다", async (published_at) => {
  expect((await post({ status: "published", published_at })).status).toBe(400);
});

test("미래 날짜로 공개하면 지금으로 바꾸고, 작성 중인 글에는 공개일을 두지 않는다", async () => {
  const [future] = await (await post({ status: "published", published_at: "2099-01-01" })).json();
  expect(new Date(future.published_at).getTime()).toBeLessThanOrEqual(Date.now() + 1000);
  const [draft] = await (await post({ slug: "d2", published_at: "2026-01-01" })).json();
  expect(draft.published_at).toBeNull();
});

test.each([["공백으로 부풀린 내용", { body_ko: " ".repeat(5000) + "a" }], ["줄바꿈뿐인 제목", { title_ko: "\n\t\n" }], ["공백뿐인 영어", { title_en: "\n", body_en: "\n" }]])(
  "%s은 저장되지 않는다", async (_name, body) => expect((await post(body)).status).toBe(400));

test("되돌리기가 함수 안에서 다른 쓰기와 줄을 선다", async () => {
  // PGlite는 연결이 하나라 동시 실행을 재현할 수 없다. 지우기 전에 잠금을 잡는지만 확인한다.
  const { rows } = await b.pg.query<{ src: string }>("select prosrc src from pg_proc where proname = 'replace_news'");
  expect(rows[0].src.indexOf("pg_advisory_xact_lock")).toBeGreaterThan(-1);
  expect(rows[0].src.indexOf("pg_advisory_xact_lock")).toBeLessThan(rows[0].src.indexOf("delete from"));
});

test("401 응답이 JSON이 아니어도 로그인 만료로 처리한다", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response("<html>Unauthorized</html>", { status: 401 });
  try { await expect(api.fetchOwnerStore("x")).rejects.toBeInstanceOf(api.AuthExpired); } finally { globalThis.fetch = real; }
});
