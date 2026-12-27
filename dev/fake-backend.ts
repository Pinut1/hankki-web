// 개발·테스트용 가짜 서버. 실제 Supabase와 테이블오더를 건드리지 않고 모든 기능을 돌려 본다.
//  - DB는 진짜 PostgreSQL(PGlite)이고 db/001_news.sql을 그대로 실행한다. 그래서 RLS·제약·트리거까지 확인된다.
//  - PostgREST는 이 프로젝트가 쓰는 요청 모양만 흉내 낸다 (eq 필터, order, select, return=representation).
import { createServer, type IncomingMessage } from "node:http";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { seedNews } from "../src/lib/seed-news";

export const ANON_KEY = "anon-key";
export const OWNER_TOKEN = "owner-token"; // hankki 사장님
export const OTHER_TOKEN = "other-token"; // 다른 매장 사장님
export const GUEST_TOKEN = "guest-token"; // 로그인은 했지만 사장님이 아님
const USERS: Record<string, string> = {
  [OWNER_TOKEN]: "00000000-0000-4000-8000-000000000001",
  [OTHER_TOKEN]: "00000000-0000-4000-8000-000000000002",
  [GUEST_TOKEN]: "00000000-0000-4000-8000-000000000003",
};

const BASE_SQL = `
  create role anon nologin; create role authenticated nologin;
  create schema auth; grant usage on schema auth to anon, authenticated;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create table public.stores (id text primary key, name text not null);
  create table public.owners (user_id uuid primary key, store_id text not null references public.stores(id));
  grant select on public.owners to authenticated;
  alter table public.owners enable row level security;
  create policy owners_self on public.owners for select to authenticated using (user_id = (select auth.uid()));
  insert into public.stores values ('hankki', '한끼식당'), ('other', '옆집');
  insert into public.owners values ('${USERS[OWNER_TOKEN]}', 'hankki'), ('${USERS[OTHER_TOKEN]}', 'other');
`;

const readBody = async (req: IncomingMessage) => {
  let s = "";
  for await (const chunk of req) s += chunk;
  return s ? JSON.parse(s) : {};
};
const ident = (s: string) => {
  if (!/^[a-z_]+$/.test(s)) throw new Error(`bad identifier ${s}`);
  return s;
};

export async function startFakeBackend(port = 0) {
  const pg = new PGlite();
  await pg.exec(BASE_SQL);
  const migration = readFileSync(new URL("../db/001_news.sql", import.meta.url), "utf8");
  await pg.exec(migration);
  await pg.exec(migration); // 두 번 실행해도 되는지 항상 같이 확인
  const freshMenu = () => JSON.parse(readFileSync(new URL("./menu.json", import.meta.url), "utf8"));
  let menu = freshMenu();
  let down = false; // 장애 흉내
  let loginBusy = false; // 체험 로그인 요청이 몰린 상황

  const asUser = <T>(token: string, sql: string, params: unknown[] = []) =>
    pg.transaction(async (tx) => {
      const uid = USERS[token] ?? "";
      await tx.exec(`set local role ${uid ? "authenticated" : "anon"}`);
      await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [uid]);
      return tx.query<T>(sql, params);
    });

  async function seed() {
    await asUser(OWNER_TOKEN, "select public.replace_news('hankki', $1::jsonb)", [JSON.stringify(seedNews)]);
    menu = freshMenu();
  }
  await seed();

  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://x");
    const send = (status: number, body?: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(body === undefined ? "" : JSON.stringify(body));
    };
    const token = (req.headers.authorization ?? "").replace("Bearer ", "");
    try {
      if (url.pathname === "/__reset") { down = loginBusy = false; await seed(); return send(200, {}); }
      if (url.pathname === "/__down") { down = true; return send(200, {}); }
      if (url.pathname === "/__login-busy") { loginBusy = true; return send(200, {}); }
      if (down) return send(503, { error: "down" });

      if (url.pathname === "/api/demo-login" && loginBusy) return send(429, { error: "rate_limited" });
      if (url.pathname === "/api/demo-login") return send(200, { access_token: OWNER_TOKEN, expires_in: 3600 });
      if (url.pathname === "/api/menu") {
        if (req.method === "GET") return send(200, menu);
        if (token !== OWNER_TOKEN) return send(401, { error: "owner_only" });
        const item = menu.items.find((m: { id: string }) => m.id === url.searchParams.get("id"));
        if (!item) return send(404, { error: "not_found" });
        Object.assign(item, await readBody(req));
        return send(200, menu);
      }

      // ----- PostgREST -----
      if (req.headers.apikey !== ANON_KEY) return send(401, { message: "No API key found in request" });
      if (token !== ANON_KEY && !USERS[token]) return send(401, { message: "JWT expired", code: "PGRST303" });
      const path = url.pathname.replace("/rest/v1/", "");
      if (path === "rpc/replace_news") {
        const b = await readBody(req);
        const r = await asUser<{ n: number }>(token, "select public.replace_news($1, $2::jsonb) n", [b.p_store_id, JSON.stringify(b.p_posts)]);
        return send(200, r.rows[0].n);
      }
      const table = `public.${ident(path)}`;
      const params: unknown[] = [];
      const p = (v: unknown) => `$${params.push(v)}`;
      const cols = (url.searchParams.get("select") ?? "*").split(",").map((c) => (c === "*" ? c : ident(c))).join(",");
      const filters = [...url.searchParams].filter(([k]) => k !== "select" && k !== "order");
      const where = () => filters.length
        ? " where " + filters.map(([k, v]) => {
            if (!v.startsWith("eq.")) throw new Error(`unsupported filter ${v}`);
            return `${ident(k)} = ${p(v.slice(3))}`; // 컬럼 타입으로 비교 (잘못된 uuid는 PostgREST처럼 400)
          }).join(" and ")
        : "";
      const returning = req.headers.prefer?.includes("representation") ? ` returning ${cols}` : "";
      let sql: string;
      if (req.method === "GET") {
        const order = url.searchParams.get("order");
        sql = `select ${cols} from ${table}${where()}` +
          (order ? " order by " + order.split(",").map((o) => { const [c, d] = o.split("."); return `${ident(c)} ${d === "desc" ? "desc" : "asc"}`; }).join(",") : "");
      } else if (req.method === "DELETE") {
        sql = `delete from ${table}${where()}`;
      } else {
        const entries = Object.entries(await readBody(req));
        sql = req.method === "POST"
          ? `insert into ${table} (${entries.map(([k]) => ident(k)).join(",")}) values (${entries.map(([, v]) => p(v)).join(",")})${returning}`
          : `update ${table} set ${entries.map(([k, v]) => `${ident(k)} = ${p(v)}`).join(",")}${where()}${returning}`;
      }
      if (req.method === "DELETE") { await asUser(token, sql, params); res.writeHead(204); return res.end(); }
      // 날짜를 JS Date로 바꾸지 않고 PostgREST처럼 DB가 만든 JSON을 그대로 보낸다
      const r = returning || req.method === "GET"
        ? await asUser<{ j: unknown }>(token, `with t as (${sql}) select to_jsonb(t) j from t`, params)
        : { rows: (await asUser(token, sql, params), []) };
      return send(req.method === "POST" ? 201 : 200, r.rows.map((x) => x.j));
    } catch (e) {
      const { code, message } = e as { code?: string; message: string };
      // PostgREST와 같은 규칙: 권한 없음 403(로그인)/401(비로그인), 중복 409, 그 밖의 입력 오류 400
      const status = code === "42501" ? (USERS[token] ? 403 : 401) : code === "23505" ? 409 : 400;
      return send(status, { code, message });
    }
  });
  await new Promise<void>((r) => server.listen(port, "127.0.0.1", r));
  const address = server.address() as { port: number };
  return {
    url: `http://127.0.0.1:${address.port}`,
    pg, asUser, seed,
    close: async () => { await new Promise((r) => { server.closeAllConnections(); server.close(r); }); await pg.close(); },
  };
}

if (process.argv[1]?.endsWith("fake-backend.ts")) {
  startFakeBackend(Number(process.env.FAKE_PORT ?? 4010)).then((b) => console.log(`fake backend ${b.url}`));
}
