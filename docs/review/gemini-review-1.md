# hankki-web 코드 검토 (1차)

- 검토 기준: Next.js `16.5.3` (`node_modules/next/dist/docs/` 확인), React `19.3.1`, TypeScript, PostgreSQL(PGlite에서 SQL 재현 검증), `npm test` 40/40 통과 및 `npm run typecheck`·`npm run lint` 통과 확인.
- 심각도 기준: **P0 배포 금지** / **P1 고쳐야 함** / **P2 하면 좋음**

---

## 1. 권한 (`db/001_news.sql`, Supabase REST 직접 호출 및 테이블오더 영향)

### [P0 배포 금지] `published_at`에 `-infinity`·기원전 날짜를 직접 삽입해 사이트 전체 500 크래시 유발
- **위치:** `db/001_news.sql:44-46,58`, `src/lib/i18n.ts:37-38`, `src/app/[lang]/page.tsx:41`, `src/app/[lang]/news/page.tsx:25`, `src/components/news-article.tsx:17`, `src/components/news-editor.tsx:81`
- **실제로 터지는 순서:**
  1. 공격자가 `POST /api/demo-login`으로 데모 사장님 토큰을 얻고 Supabase REST `POST /rest/v1/news_posts` (또는 `POST /rest/v1/rpc/replace_news`)를 직접 호출해 `status: "published"`, `published_at: "-infinity"` (또는 `"0100-01-01 00:00:00+00 BC"`)를 보낸다.
  2. `authenticated`에 `insert(..., published_at)` 컬럼 권한이 열려 있고(`db/001_news.sql:58`), `news_before_write()`는 `published_at is null or published_at > now()`만 보정하므로(`db/001_news.sql:44-46`) 그대로 저장된다(PGlite에서 삽입 및 `to_json` 반환값 `"-infinity"`, `"0100-01-01T00:00:00+00:00 BC"` 재현 완료).
  3. 다음 방문자가 `/ko`, `/en`, `/ko/news`, `/en/news`, `/ko/news/<slug>`를 열면 `formatDate(p.published_at!, lang)`가 `new Intl.DateTimeFormat(...).format(new Date("-infinity"))`를 호출하고 `RangeError: Invalid time value`가 던져져 공개 페이지 전체가 에러 화면으로 깨진다.
  4. 해당 글을 지우려고 `/admin/news/[id]`에 들어가도 미리보기 `<NewsArticle>`(`news-editor.tsx:81`)가 같은 `formatDate`를 호출해 편집 화면까지 크래시한다(전체 초기화 `resetNews` 외에는 개별 삭제 불가).
- **고치는 방법:**
  - `db/001_news.sql`: `news_posts`에 `check (published_at is null or (isfinite(published_at) and published_at >= '2020-01-01T00:00:00Z'::timestamptz))` 제약을 추가한다. `news_before_write()`에서 `tg_op = 'INSERT'`이고 `new.status = 'draft'`이면 `new.published_at := null`로 강제한다.
  - `src/lib/i18n.ts:37-38`: `const d = new Date(iso); if (Number.isNaN(d.getTime())) return "";`처럼 방어 처리를 둔다.

### [P0 배포 금지] `length(btrim(...))` 체크 제약 우회로 텍스트 길이 제한 무력화 및 대용량 공백 적재
- **위치:** `db/001_news.sql:10-13`
- **실제로 터지는 순서:**
  1. `db/001_news.sql:10-13`은 `length(btrim(body_ko)) between 1 and 4000`처럼 `btrim` 후의 길이만 검사하고 원본 컬럼 길이를 제한하지 않는다. 또한 `btrim(x)`는 ASCII 공백(`' '`)만 제거하고 `\n`, `\t`, `\r`은 제거하지 않는다.
  2. 데모 사장님 토큰으로 Supabase REST에 `body_ko: " ".repeat(500000) + "a" + " ".repeat(500000)`를 보내면 `btrim` 결과가 `"a"`(길이 1)가 되어 제약이 통과된다(PGlite에서 200,001자 삽입, `\n\t`만 있는 빈 제목 삽입 모두 재현 완료).
  3. 30개 글 × 4개 컬럼에 수 MB~수십 MB 공백을 채울 수 있다. `fetchPublishedNews()`(`src/lib/backend.ts:65`)가 매번 모든 공개 글의 `body_ko`/`body_en` 전체를 한 번에 읽으므로 공유 Supabase DB의 디스크·이그레스를 소모하고, Next.js 캐시 항목 크기 한도(Vercel Data Cache 2MB 제한 — 추정)를 초과하거나 서버리스 메모리/응답 지연을 유발한다.
- **고치는 방법:**
  - 원본 길이와 공백 제거 후 비어있지 않음을 동시에 검사한다. 예:
    ```sql
    title_ko text not null check (length(title_ko) between 1 and 80 and btrim(title_ko, E' \t\n\r') <> ''),
    body_ko  text not null check (length(body_ko)  between 1 and 4000 and btrim(body_ko,  E' \t\n\r') <> ''),
    title_en text          check (length(title_en) between 1 and 120 and btrim(title_en, E' \t\n\r') <> ''),
    body_en  text          check (length(body_en)  between 1 and 6000 and btrim(body_en,  E' \t\n\r') <> '')
    ```

### [P1 고쳐야 함] `replace_news` 동시 실행 시 Advisory Lock 누락으로 `23505` 충돌
- **위치:** `db/001_news.sql:76-90` (비교: `db/001_news.sql:33`)
- **실제로 터지는 순서:**
  1. `replace_news`는 `pg_advisory_xact_lock`을 잡지 않고 `delete from public.news_posts where store_id = p_store_id`를 먼저 실행한 뒤 `insert` 단계(트리거)에서 락을 잡는다.
  2. 크론과 사장님 "처음 상태로 되돌리기" 클릭이 겹치거나 두 탭에서 동시에 호출되면, 트랜잭션 A가 기존 행을 삭제하고 새 4행을 삽입·커밋하는 동안 트랜잭션 B의 `DELETE`는 기존 행 락에서 대기하다 A 커밋 후 0행을 삭제하고 종료한다(`READ COMMITTED`).
  3. 이어서 B가 `INSERT`에 들어가 A가 방금 커밋한 4행과 동일한 `slug`를 삽입하면서 `23505` unique 위반으로 실패한다.
- **고치는 방법:** `replace_news` 본문의 `delete` 실행 전에 `perform pg_advisory_xact_lock(hashtext('news_posts:' || p_store_id));`를 추가한다.

### [P2 하면 좋음] `BEFORE INSERT` 트리거가 RLS `WITH CHECK`보다 먼저 실행되어 타 매장 글 30개 여부 노출
- **위치:** `db/001_news.sql:31-36`
- **실제로 터지는 순서:**
  1. `hankki`에 공개 글이 30개일 때 다른 매장 사장님(`other`)이 `store_id = 'hankki'`로 `INSERT`를 시도하면, `BEFORE INSERT` 트리거 `news_before_write()`가 RLS `WITH CHECK`보다 먼저 실행된다.
  2. `news_public_read` 정책으로 `hankki`의 공개 글 30개가 카운트되어 권한 오류(`42501`) 대신 `P0001 news_limit`가 반환된다(PGlite 재현 완료). 또한 RLS 거부 직전까지 `pg_advisory_xact_lock`을 잠깐 점유한다.
- **고치는 방법:** `news_before_write()`의 30개 제한을 `AFTER INSERT` 트리거로 옮기거나, `BEFORE INSERT`에서 `owners` 소유 여부를 먼저 확인한다.

### 테이블오더 기존 표(`orders`, `menus`, `stores`, `owners`) 영향 검토
- **SQL 권한 측면:** `db/001_news.sql`은 `public.news_posts`와 `public.replace_news(text, jsonb)`에만 권한을 부여·회수하며 `orders`, `menus`, `stores`, `owners`의 권한이나 RLS 정책을 변경하지 않는다. `store_id`가 `public.stores(id) on delete cascade`를 참조하지만 쓰기 시 `stores` 행에 `FOR KEY SHARE` 잠금만 걸리므로 일반적인 주문/메뉴 조회·갱신을 막지 않는다.
- **공유 인프라 측면:** 테이블오더와 같은 Supabase DB 인스턴스를 공유하므로 위 P0의 공백 패딩 대용량 적재나 `replace_news` 반복 호출은 같은 DB의 디스크·이그레스·I/O를 소모해 테이블오더에 영향을 줄 수 있다.
- **테이블오더 자체 권한(추정):** 데모 사장님 토큰으로 Supabase REST를 통해 `orders`, `menus`, `owners`를 직접 읽거나 쓸 수 있는지는 이 저장소에 없는 `table-order` 마이그레이션의 RLS/권한 설정에 달려 있어 본 저장소만으로는 확인할 수 없다(추정).

---

## 2. 서버 액션과 세션 (`src/app/admin/actions.ts`, `src/lib/session.ts`)

### [P1 고쳐야 함] `removeNews`·`resetNews` 예외 미처리 및 `401` 비-JSON 응답·오염 쿠키 처리 누락
- **위치:** `src/app/admin/actions.ts:83-95`, `src/lib/session.ts:24-34`, `src/lib/backend.ts:32-43`
- **실제로 터지는 순서:**
  1. `removeNews`/`resetNews`는 `guarded()`를 쓰지 않아 `deleteNews`/`replaceNews` 호출 시점에 토큰이 만료(`AuthExpired`)되거나 백엔드가 장애(`BackendError`)를 반환하면 안내나 로그인 리다이렉트 대신 `src/app/admin/error.tsx`("서버에 연결하지 못했습니다.")로 떨어진다.
  2. `backend.ts:32-39`에서 `JSON.parse(text)`가 `if (res.status === 401) throw new AuthExpired()`보다 먼저 실행된다. Supabase/테이블오더(또는 프록시)가 JSON이 아닌 본문으로 `401`을 반환하면 `AuthExpired` 대신 `BackendError("invalid JSON", 502)`가 던져져 로그인 만료 처리가 깨진다.
  3. `session.ts:24-34`의 `getOwner()`는 `owner_token` 쿠키 값을 검증 없이 `Authorization: Bearer ${token}` 헤더에 넣는다. 쿠키에 비-ASCII나 개행 등 잘못된 헤더 문자가 들어가면 Node `fetch`가 `TypeError`를 던지고 `backend.ts:30`이 이를 `BackendError(503)`로 감싸며, `getOwner()`가 `AuthExpired`가 아니므로 그대로 rethrow해 `/admin` 접근이 로그인 화면으로 가지 못하고 500 에러 화면에 갇힌다.
- **고치는 방법:**
  - `backend.ts:32-39`: `if (res.status === 401) throw new AuthExpired();`를 `JSON.parse`보다 먼저 실행한다.
  - `session.ts:25`: `if (!token || !/^[\x21-\x7e]+$/.test(token)) return null;`로 헤더 안전성 검증을 추가한다.
  - `actions.ts:83-95`: `removeNews`/`resetNews`에서도 `AuthExpired`는 `redirect("/admin/login")`으로 보내거나 `useActionState`+`guarded()` 패턴으로 일관되게 처리한다.

### [P1 고쳐야 함] `getOwner()`/`fetchOwnerStore()`가 `STORE_ID`("hankki") 소속 사장님인지 검증하지 않음
- **위치:** `src/lib/backend.ts:82-85`, `src/lib/session.ts:24-34`, `src/app/admin/actions.ts:60-66,100-102`
- **실제로 터지는 순서:**
  1. `fetchOwnerStore(token)`은 `owners?select=store_id`로 첫 행(`rows[0]`)만 돌려주고 `STORE_ID`("hankki")와 일치하는지 확인하지 않는다.
  2. 다른 매장(`other`) 사장님의 유효한 Supabase JWT를 `owner_token` 쿠키에 넣고 `/admin`에 접속하면 `getOwner()`가 `{ token, store: "other" }`를 반환해 한끼식당 관리 화면 진입이 허용된다.
  3. RLS 덕분에 `hankki`의 `news_posts` 데이터는 수정하지 못하지만, 자기 매장 글을 저장할 때 `updateTag("news")`로 `hankki` 홈페이지 캐시를 무효화할 수 있고 `/admin/menu`에서 `hankki` 메뉴 관리 화면을 연다(실제 `/api/menu` PATCH가 다른 매장 사장님을 막는지는 테이블오더 서버 구현에 의존 — 추정). 또한 한 사용자가 여러 매장을 소유하는 구조라면 `order` 없이 `rows[0]`이 임의 매장을 집는다.
- **고치는 방법:** `fetchOwnerStore` 쿼리를 `owners?store_id=eq.${STORE_ID}&select=store_id`로 한정하고 `rows[0]?.store_id === STORE_ID ? STORE_ID : null`을 반환한다.

---

## 3. 캐시와 라우팅 (`src/lib/data.ts`, `updateTag`/`revalidateTag`, `ensureStatic`, `generateStaticParams`, `proxy.ts`)

### [P0 배포 금지] `proxy.ts` matcher 누락 + `[lang]` 미검증으로 `/robots.txt`·`/sitemap.xml`·`/admin2` 요청 시 500 크래시
- **위치:** `src/proxy.ts:15`, `src/app/[lang]/layout.tsx:14-15,24-25`, `src/app/[lang]/page.tsx:9-10`, `src/app/[lang]/menu/page.tsx:9,13-14`, `src/app/[lang]/news/page.tsx:9,13-14`, `src/app/[lang]/news/[slug]/page.tsx:25,31`, `src/app/[lang]/not-found.tsx:7-10`
- **실제로 터지는 순서:**
  1. `src/proxy.ts:15`의 matcher는 `"/((?!_next|api|admin|.*\\.[a-z0-9]+$).*)"`이다. 확장자가 붙은 모든 경로(`/robots.txt`, `/sitemap.xml`, `/apple-touch-icon.png`, `/foo/bar.png`)와 `admin`/`api`/`_next` 접두사로 시작하는 경로(`/admin2`, `/api-docs`)는 프록시를 건너뛴다.
  2. 이 요청들은 App Router의 동적 루트 세그먼트 `src/app/[lang]`에 `lang = "robots.txt"`, `lang = "admin2"`, `lang = "foo"` 등으로 매칭된다(`cacheComponents: true`에서는 `dynamicParams = false`가 지원되지 않아 `generateStaticParams` 밖의 값도 렌더링됨 — `generate-static-params.md:56`).
  3. `LangLayout` 및 `generateMetadata`가 `isLang(lang)` 검증 없이 `(await langParam()) as Lang`으로 단언하고 `dict[lang]`을 읽으므로 `undefined`가 되고, `t.name` 접근에서 `TypeError: Cannot read properties of undefined (reading 'name')`가 발생한다.
  4. `src/app/[lang]/layout.tsx`는 루트 레이아웃이고 `src/app/global-error.tsx`도 없어 `[lang]/error.tsx`가 이 에러를 잡지 못하며(`error.md:96`), 검색 크롤러나 브라우저의 `/robots.txt`·`/apple-touch-icon.png` 요청마다 HTTP 500이 반환된다.
- **고치는 방법:**
  - `src/proxy.ts:15`: 부정 전방탐색에 경계를 둔다 (`"/((?!_next(?:/|$)|api(?:/|$)|admin(?:/|$)|favicon\\.ico$).*)"` 등, 실제 존재하는 정적 파일만 제외).
  - `[lang]` 하위의 `layout.tsx`, `page.tsx`, `menu/page.tsx`, `news/page.tsx`, `news/[slug]/page.tsx`에서 `langParam()`을 바로 캐스팅하지 말고 `if (!lang || !isLang(lang)) notFound()`를 수행하는 공통 헬퍼를 사용한다(`dynamic-routes.md:128-144`). `src/app/[lang]/not-found.tsx`도 `isLang(lang) ? lang : "ko"`로 방어하고, 필요하면 루트 `src/app/not-found.tsx`·`src/app/robots.ts`를 둔다.

### [P1 고쳐야 함] `cacheLife` `expire` 만료 및 `updateTag` 즉시 만료로 장애 시 캐시 폴백 불가
- **위치:** `src/lib/data.ts:9-22`, `src/app/admin/actions.ts:66,86,93,102`, `src/app/[lang]/page.tsx:11`
- **실제로 터지는 순서:**
  1. `cacheLife("minutes")`는 `stale: 5분, revalidate: 1분, expire: 1시간`, `cacheLife("hours")`는 `stale: 5분, revalidate: 1시간, expire: 1일`이다(`cacheLife.md:143-144`).
  2. 방문자가 적은 포트폴리오 사이트에서 1시간 이상 트래픽이 없다가 테이블오더 서버가 잠깐 멈춘 상태에서 `/ko`나 `/ko/menu`에 접속하면, `expire`(1시간)가 지났기 때문에 Next.js는 만들어 둔 캐시를 버리고 동기 재요청을 시도한다(`cacheLife.md:127`). `fetchMenu()`가 예외를 던지면 방문자는 기존 페이지가 아니라 `error.tsx`("잠시 불러오지 못했습니다.")를 보게 된다. 홈(`/ko`, `/en`)은 `Promise.all([getMenu(), getNews()])`를 함께 기다리므로 둘 중 하나만 실패해도 홈 전체가 깨진다.
  3. 또한 `saveNews`/`saveMenuItem`이 호출하는 `updateTag`는 캐시를 즉시 만료시키므로(`updateTag.md:16`), 저장 직후 업스트림 장애가 발생해도 기존 페이지를 서빙하지 못하고 에러 화면이 뜬다.
- **고치는 방법:**
  - 장애 시 마지막 성공 페이지를 유지하려면 `cacheLife({ revalidate: 60 })`(메뉴), `cacheLife({ revalidate: 3600 })`(소식)처럼 `expire`를 생략해 `default`의 무제한 `expire`를 상속받거나(`cacheLife.md:129`), `expire`를 충분히 길게(`max` 수준) 설정한다.
  - 홈(`/ko`)에서 메뉴 장애가 소식 영역까지 깨뜨리지 않게 하려면 섹션별 `<Suspense>` + 개별 에러 바운더리 분리를 검토한다.

### [P1 고쳐야 함] `/api/cron/reset`의 `revalidateTag(..., "max")`로 새벽 초기화 직후 첫 방문자에게 훼손된 구 페이지 노출
- **위치:** `src/app/api/cron/reset/route.ts:18-19`
- **실제로 터지는 순서:**
  1. 새벽 03:10 KST(`vercel.json:3`, `10 18 * * *`)에 크론이 실행되어 `replaceNews`로 DB를 초기 상태로 되돌린 뒤 `revalidateTag("news", "max")`와 `revalidateTag("menu", "max")`를 부른다.
  2. `revalidateTag(tag, "max")`는 stale-while-revalidate이므로(`revalidateTag.md:21-23,30`) 호출 시점에 재렌더링하지 않고, 초기화 이후 **첫 번째 방문자**에게 초기화 전(누군가 써 둔 데모 글이 남은) 구 페이지를 그대로 응답한 뒤에야 백그라운드로 새 페이지를 만든다.
  3. `e2e/site.spec.ts:6`의 `beforeEach`도 `/api/cron/reset`에 의존하므로 테스트 간 첫 요청이 stale 응답을 받을 여지가 있다.
- **고치는 방법:** Route Handler에서 즉시 만료가 필요할 때 Next.js 16.5가 권장하는 `revalidateTag("news", { expire: 0 })`, `revalidateTag("menu", { expire: 0 })`을 사용한다(`revalidateTag.md:150-154`).

### [P2 하면 좋음] Vercel 서버리스에서의 `"use cache"` 공유 한계 및 동적 `process.env[name]` 캐시 키 무효화
- **위치:** `src/lib/data.ts:9-22`, `src/lib/backend.ts:19-23`
- **실제로 터지는 순서:**
  1. `backend.ts:19-23`이 `process.env[name]`으로 동적 접근을 하고 있고 `data.ts`의 `"use cache"` 함수가 이를 호출한다. Next.js 16.5 Turbopack은 동적 `process.env[key]`를 정적 분석하지 못해 캐시 키에 빌드 ID를 포함시키므로 배포 간 캐시 재사용이 꺼진다(`use-cache.md:89`, `use-cache-remote.md:104-115`).
  2. 기본 `"use cache"`는 런타임에 인스턴스별 인메모리 캐시를 사용한다(`use-cache.md:260-265`). 서버리스에서 `updateTag("news")` 후 `/ko`, `/en`, `/ko/news`, `/en/news`, `/ko/news/*`가 서로 다른 함수 인스턴스에서 재검증되면 인스턴스 간 `getNews()`/`getMenu()` 결과가 공유되지 않아 각 라우트마다 Supabase/테이블오더를 중복 호출할 수 있다(Vercel 기본 어댑터가 `"use cache"`를 원격 저장소로 승격하는지 여부는 플랫폼 구현 의존 — 추정).
- **고치는 방법:** `backend.ts`에서 `process.env.SUPABASE_URL`, `process.env.SUPABASE_ANON_KEY`, `process.env.TABLE_ORDER_URL`을 정적 프로퍼티 접근으로 읽는다. 업스트림 중복 호출을 줄여야 한다면 `"use cache: remote"` 전환을 검토한다.

---

## 4. React (`src/components/news-editor.tsx`, `src/components/menu-item-form.tsx`)

### [P1 고쳐야 함] Next.js 16.5 `<Activity>`(`cacheComponents: true`)로 인한 폼 상태 오염 및 DOM `id` 충돌
- **위치:** `next.config.ts:4`, `src/app/admin/news/[id]/page.tsx:19,23`, `src/components/news-editor.tsx:11,33-41,58-68,91-93`, `src/components/menu-item-form.tsx:8-10,23`
- **실제로 터지는 순서:**
  1. `cacheComponents: true`에서는 라우트 이동 시 이전 페이지가 언마운트되지 않고 React `<Activity mode="hidden">`으로 최대 3개까지 DOM과 상태가 유지된다(`preserving-ui-state.md:17-19`).
  2. **새 글 작성 폼 잔존:** `/admin/news/new`에서 글을 쓰고 저장하면 `saveNews`가 `redirect("/admin/news/<uuid>")`를 실행해 `dispatch({ type: "saved" })`가 실행되지 못한 채 `/admin/news/new`가 hidden 상태로 남는다. 이후 `/admin` → "새 소식 쓰기"(`/admin/news/new`)로 다시 들어가면 직전에 만든 글의 제목·내용·slug가 그대로 채워져 있고 "저장하지 않은 내용이 있습니다"가 뜬다(`preserving-ui-state.md:184-187`).
  3. **편집·메뉴 폼의 구버전 props 무시:** `/admin/news/[id]`(`useReducer(..., initEditor)`)와 `/admin/menu`(`useState(String(item.price))`, `useState(item.isSoldOut)`)는 마운트 시 1회만 props를 읽는다.
     - `/admin/menu`에서 항목 A를 저장하면 `updateTag("menu")`가 `/admin/menu`를 서버에서 다시 렌더링해 최신 `item` props를 내려주지만, 다른 탭/테이블오더에서 바뀐 항목 B의 `price`/`isSoldOut`이 `MenuItemForm`의 로컬 `useState`에 반영되지 않는다. 이 상태에서 항목 B의 품절만 바꿔 저장하면 예전 가격으로 덮어쓴다.
     - 다른 관리 탭에 갔다 `<Link>`로 돌아와도 `<Activity>`가 지난 `version`·입력값·`"저장했습니다."`/`"공개했습니다."` 메시지를 그대로 유지한다(`preserving-ui-state.md:214-220`).
  4. **DOM `id` 충돌:** `/admin/news/new`가 hidden으로 DOM에 남은 상태에서 `/admin/news/<uuid>`(또는 글 A → 글 B 이동)가 열리면 `id="title_ko"`, `id="body_ko"`, `id="slug"`, `id="title_ko-error"`가 DOM에 중복 존재한다(`preserving-ui-state.md:101`). `<label htmlFor="title_ko">` 클릭 시 먼저 나오는 숨겨진 입력에 매칭되어 포커스가 안 잡히고 `aria-describedby` 연결도 깨진다.
- **고치는 방법:**
  - `NewsEditor`의 입력/에러 `id`에 React `useId()` 접두사를 붙인다.
  - `/admin/news/new`에서는 `useLayoutEffect` cleanup 또는 저장 성공 시 초기화(혹은 `useRouter().bfcacheId`를 `key`로 사용, `preserving-ui-state.md:21,239-248`)로 새 글 폼과 stale 상태 메시지를 비운다.
  - `/admin/news/[id]`는 `key={`${post.id}:${post.version}`}`으로 주거나, `NewsEditor`/`MenuItemForm`에서 서버 props 변경 시(dirty가 아닐 때) 로컬 상태를 동기화하고 `useLayoutEffect` cleanup으로 stale 결과 메시지를 정리한다.

### [P1 고쳐야 함] `NewsEditor` 영어 탭에서 한국어 오류 표시 누락 & 네트워크/액션 실패 시 작성 중인 글 유실
- **위치:** `src/components/news-editor.tsx:15-23,44,50-55`, `src/components/menu-item-form.tsx:8`
- **실제로 터지는 순서:**
  1. 사용자가 영어 탭(`tab === "en"`)에서 한국어 제목이나 본문이 비어 있는(또는 글자 수 초과) 상태로 저장을 누르면 서버가 `{ errors: { title_ko: "..." }, message: "표시된 칸을 확인해 주세요." }`를 반환한다. `news-editor.tsx:44,53`은 `enHasError`만 검사해 영어 버튼에 `(확인 필요)`를 붙이고, 한국어 버튼에는 오류 표시를 하지 않아 화면 어디에도 오류가 보이지 않는다.
  2. `news-editor.tsx:20`의 `await save(prev, form)`에 `try/catch`가 없다. 저장 순간 네트워크가 끊기거나 배포 직후 액션 ID 불일치("Failed to find Server Action", `server-actions.md:177`)로 Promise가 reject되면 `src/app/admin/error.tsx`로 넘어가 `NewsEditor`가 언마운트되고 작성하던 본문이 전부 사라진다(`MenuItemForm`도 동일하게 페이지 전체가 에러 화면으로 전환).
- **고치는 방법:**
  - `const koHasError = Boolean(result.errors?.title_ko || result.errors?.body_ko);`를 추가해 한국어 버튼에도 `(확인 필요)`를 표시하거나, 오류 발생 시 첫 오류 필드가 있는 탭으로 자동 전환한다.
  - `useActionState` 래퍼에서 `try { const next = await save(prev, form); ... } catch { return { message: "저장에 실패했습니다. 네트워크를 확인하거나 새로고침 전에 내용을 복사해 주세요." }; }`로 감싼다(단, `redirect` 내부 신호는 Next.js가 던지는 에러이므로 `isRedirectError` 또는 `unstable_rethrow`로 다시 던져야 함).

### [P2 하면 좋음] `NewsEditor`·`MenuItemForm` 접근성 및 입력 상태 피드백 결함
- **위치:** `src/app/admin/news/[id]/page.tsx:12-28`, `src/components/news-editor.tsx:59,62,75`, `src/components/menu-item-form.tsx:13-23`
- **실제로 터지는 순서:**
  1. `/admin/news/[id]` 페이지에 `<h1>`이 전혀 없고 미리보기 영역의 `<h2>`만 존재해 스크린리더 헤딩 구조가 깨진다.
  2. `MenuItemForm`에서 잘못된 가격을 입력해 저장 실패해도 `<input name="price">`에 `aria-invalid`와 `aria-describedby`가 없다.
  3. `MenuItemForm`에서 저장 성공 후 `"저장했습니다."`가 뜬 상태에서 사용자가 가격이나 품절을 다시 수정해도 `"저장했습니다."` 문구가 사라지지 않아 이미 저장된 것으로 오인할 수 있다.
  4. `MenuItemForm`의 `<label>` 안에 `"원"`이 포함되어 입력의 접근성 이름이 `"가격 원"`이 되며, 12개 행 모두 동일한 `"가격 원"`, `"품절"`, `"저장"` 레이블을 써서 폼 컨트롤 목록 탐색 시 어느 메뉴인지 구분되지 않는다.
  5. `NewsEditor`의 `maxLength={80}`/`4000`은 UTF-16 코드 유닛 기준이라 서버 `parseNewsInput`/`DB length()`(코드포인트 기준)와 불일치한다(이모지 `"🍲"` 41개 입력 시 브라우저가 막음).
  6. `NewsEditor`에서 같은 검증 오류가 연속 발생하면 `<p role="status">{result.message}</p>` 텍스트가 동일해 스크린리더가 재낭독하지 않는다.
- **고치는 방법:**
  - `/admin/news/[id]/page.tsx`에 `<h1>`("새 소식 쓰기" / "소식 수정")을 추가한다.
  - `MenuItemForm`에서 `"원"`을 `<label>` 밖으로 빼고, `sr-only` 레이블에 메뉴명을 포함(`{item.name} 가격`, `{item.name} 품절`), 오류 시 `aria-invalid`/`aria-describedby`를 연결하며, 입력 변경 시 이전 `"저장했습니다."` 표시를 지운다.
  - `NewsEditor`에서 `maxLength`로 이모지를 조기 차단하지 않도록 제거하거나 코드포인트 기준으로 안내하고, 오류 시 첫 오류 필드로 포커스를 이동시킨다.

---

## 5. 테스트 (`dev/fake-backend.ts`와 실제 Supabase·테이블오더의 차이)

### [P1 고쳐야 함] `dev/fake-backend.ts` 단순화로 실제 Supabase·테이블오더·Vercel 오류를 놓침
- **위치:** `dev/fake-backend.ts:19-31,73,80-96,105,117-130`, `e2e/site.spec.ts:4-8,153-163`, `playwright.config.ts:11-16`
- **실제로 놓치는 항목:**
  1. **필터 타입 강제 캐스팅 (`dev/fake-backend.ts:105`):** 모든 `eq` 필터를 `${ident(k)}::text = $n`으로 비교한다. 실제 PostgREST는 컬럼 타입(`uuid`, `int`)으로 비교하므로 잘못된 타입이 들어가면 `400 (22P02)`를 던지지만, 가짜 서버는 조용히 `[]` (`200`)를 반환한다.
  2. **`timestamptz` 직렬화 차이 (`dev/fake-backend.ts:124`):** PGlite가 반환하는 JS `Date` 객체를 `JSON.stringify`해 응답하므로, 실제 PostgREST(`to_json`)가 반환하는 `"-infinity"`, `"0100-01-01T00:00:00+00:00 BC"`, `+00:00` 오프셋 문자열 형식을 검증하지 못한다.
  3. **PostgREST 요청 형태 누락 (`dev/fake-backend.ts:90,117-120`):** `apikey` 헤더 미검사, 실제 JWT 서명/만료 미검증, 배열 벌크 INSERT 및 `Prefer: resolution=merge-duplicates`(UPSERT) 미구현.
  4. **테이블오더 `/api/menu`·`/api/demo-login` 과도한 단순화 (`dev/fake-backend.ts:79-87`):**
     - `PATCH /api/menu`가 `token !== OWNER_TOKEN`이면 `OTHER_TOKEN`/`GUEST_TOKEN`에도 무조건 `401`을 반환한다. 실제 테이블오더가 비소유자 토큰에 `403`을 반환한다면(추정) `backend.ts`가 `AuthExpired`가 아닌 `BackendError`로 처리하는데 테스트에서 걸리지 않는다.
     - 가격 검증, `429` 레이트 리밋(`actions.ts:43` 분기)을 테스트하지 않는다.
  5. **실제 스키마 및 서버리스 환경 미반영 (`dev/fake-backend.ts:19-31`, `e2e/site.spec.ts:153-163`):**
     - `BASE_SQL`이 `table-order`의 실제 `stores`/`owners`/`orders`/`menus` 스키마·RLS·Supabase 기본 schema grants를 재현하지 않는다.
     - `e2e/site.spec.ts:153-163`은 빌드 직후 단일 `next start` 프로세스에서 캐시 만료 전 + `revalidateTag("max")` SWR 상태만 검증하므로, `expire`(1시간) 경과 후 장애나 `updateTag` 직후 장애, 멀티 인스턴스 서버리스 캐시 불일치를 잡지 못한다.
- **고치는 방법:**
  - `fake-backend.ts`에서 `::text` 캐스팅을 제거하고, `apikey` 필수 검사, `OTHER_TOKEN`/`GUEST_TOKEN`에 대한 `/api/menu` `403` 응답, `/api/demo-login` `429` 시나리오, `to_json` 기반 직렬화(또는 `published_at: '-infinity'`·공백 패딩 회귀 테스트)를 단위 테스트에 추가한다.

---

## 6. README 사실 오류 (`README.md`)

### [P1 고쳐야 함] 캐시 가용성·갱신 시점·초기화 동작에 대한 과장/부정확한 서술
- **위치:** `README.md:18,26-29,36`
- **실제 코드와 다른 점:**
  1. **`README.md:18` — "DB나 테이블오더가 멈춰도 만들어 둔 페이지는 열립니다."**
     - 실제로는 `getMenu()`(`cacheLife("minutes")`, `expire: 1시간`)와 `getNews()`(`cacheLife("hours")`, `expire: 1일`)에 유한한 만료 시간이 있어 트래픽이 끊긴 뒤 장애가 나면 기존 페이지가 열리지 않고 에러 화면이 뜬다. `updateTag` 직후 장애 시에도 동일하다.
  2. **`README.md:18` — "테이블오더 앱에서 바꾼 메뉴는 1분쯤 뒤에 반영됩니다."**
     - `cacheLife("minutes")`의 서버 `revalidate`는 1분 SWR이므로 1분 뒤 첫 방문자는 여전히 옛 메뉴를 보고 다음 방문자부터 바뀐 메뉴를 본다. 또한 클라이언트 라우터 캐시 `stale`은 5분(`cacheLife.md:143`)이라 사이트 내 페이지 이동 시 최대 5분간 이전 메뉴가 보일 수 있다.
  3. **`README.md:36` — "매일 새벽 처음 상태로 돌아갑니다."**
     - `/api/cron/reset`이 `revalidateTag(..., "max")`(SWR)를 써서 새벽 초기화 직후 첫 방문자에게는 아직 이전(초기화 전) 화면이 보인다. (또한 이 저장소의 크론은 소식만 초기화하며 메뉴 초기화는 테이블오더 서버 측 크론에 의존한다.)
  4. **`README.md:26-29` — 실행 순서 충돌:**
     - `npm run backend`를 띄운 상태에서 `npm run test:e2e`를 실행하면 `playwright.config.ts:14`의 `reuseExistingServer: false` 때문에 포트 4010 충돌로 E2E가 실패한다. 또한 로컬 `playwright.config.ts:11`이 `channel: "chrome"`을 고정해 Chrome이 미설치된 환경에서는 실행되지 않는다.
- **고치는 방법:** 위 3번·1번·4번 섹션의 코드를 먼저 수정하거나(`expire` 연장, 크론 `{ expire: 0 }`), `README.md`의 캐시/실행 안내를 실제 동작에 맞게 고친다(`npm run test:e2e`는 `backend`를 끄고 실행하며 로컬 Chrome 필요 명시).
