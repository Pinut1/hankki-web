import { expect, test, type Page } from "@playwright/test";

const BACKEND = "http://127.0.0.1:4010";
test.beforeEach(async ({ request }) => {
  await request.get(`${BACKEND}/__reset`);
  const r = await request.get("/api/cron/reset", { headers: { authorization: "Bearer dev-secret" } });
  expect(r.ok()).toBe(true);
});

async function login(page: Page) {
  await page.goto("/admin/login");
  await page.getByRole("button", { name: "체험 로그인" }).click();
  await expect(page.getByRole("heading", { name: "소식", exact: true })).toBeVisible();
}

test("브라우저 언어에 맞는 주소로 보낸다", async ({ request }) => {
  const to = async (lang: string, path = "/") =>
    (await request.get(path, { maxRedirects: 0, headers: { "accept-language": lang } })).headers().location;
  expect(await to("ko-KR,ko;q=0.9")).toMatch(/\/ko$/);
  expect(await to("en-US,en;q=0.9,ko;q=0.5", "/menu")).toMatch(/\/en\/menu$/);
  expect(await to("fr-FR")).toMatch(/\/ko$/);
});

test("보던 페이지를 그대로 영어로 바꾼다", async ({ page }) => {
  await page.goto("/ko/menu");
  await expect(page.locator("html")).toHaveAttribute("lang", "ko");
  await page.getByRole("link", { name: "English" }).click();
  await expect(page).toHaveURL(/\/en\/menu$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { name: "Menu", level: 1 })).toBeVisible();
});

test("메뉴를 종류와 조건으로 거른다", async ({ page }) => {
  await page.goto("/ko/menu");
  const items = page.getByRole("main").getByRole("listitem");
  await expect(items).toHaveCount(12);
  await page.getByRole("button", { name: "안 매운 것만" }).click();
  await expect(page.getByRole("heading", { name: "김치찌개" })).toHaveCount(0);
  await page.getByRole("button", { name: "식사", exact: true }).click();
  await expect(page.getByRole("heading", { name: "비빔밥" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "식혜" })).toHaveCount(0);
});

test("좁은 휴대폰에서도 가격이 한 줄이고 옆으로 넘치지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/en/menu");
  const heights = await page.locator("main li").evaluateAll((rows) =>
    rows.map((r) => [...r.querySelectorAll("span")].find((s) => /^₩/.test(s.textContent ?? ""))!.getClientRects()[0].height));
  expect(Math.max(...heights)).toBeLessThan(30);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("영어 글이 없는 소식은 한국어로 보여 주고 그렇게 알린다", async ({ page }) => {
  await page.goto("/en/news/new-year-hours");
  await expect(page.getByText("only available in Korean")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveAttribute("lang", "ko");
});

test("없는 글과 작성 중인 글은 404", async ({ request }) => {
  for (const path of ["/ko/news/nope", "/ko/news/group-booking", "/en/what/ever"]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
});

test("로그인하지 않으면 관리 화면 내용이 보이지 않는다", async ({ page }) => {
  for (const path of ["/admin", "/admin/menu", "/admin/news/new"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/admin\/login$/);
  }
});

test("로그인 토큰은 브라우저 스크립트에서 읽을 수 없다", async ({ page, context }) => {
  await login(page);
  const cookie = (await context.cookies()).find((c) => c.name === "owner_token");
  expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax", path: "/admin" });
  expect(await page.content()).not.toContain(cookie!.value);
});

test("소식을 쓰고, 공개하고, 내리면 홈페이지가 바로 바뀐다", async ({ page, request }) => {
  await login(page);
  await page.getByRole("link", { name: "새 소식 쓰기" }).click();
  await page.getByLabel("제목", { exact: true }).fill("새 메뉴 <b>청국장</b>");
  await page.getByLabel("내용", { exact: true }).fill("첫 문단\n\n둘째 문단");
  await expect(page.getByLabel("미리보기").getByRole("heading")).toHaveText("새 메뉴 <b>청국장</b>");
  await page.getByLabel(/^주소/).fill("cheonggukjang");
  await page.getByRole("button", { name: "작성 중으로 저장" }).click();
  await expect(page).toHaveURL(/\/admin\/news\/[0-9a-f-]{36}$/);
  expect((await request.get("/ko/news/cheonggukjang")).status()).toBe(404);

  await page.getByRole("button", { name: "공개하기" }).click();
  await expect(page.getByRole("status")).toHaveText("공개했습니다.");
  const guest = await page.context().newPage();
  await guest.goto("/ko/news/cheonggukjang");
  await expect(guest.getByRole("heading", { level: 1 })).toHaveText("새 메뉴 <b>청국장</b>"); // 태그가 아니라 글자로
  await guest.goto("/ko");
  await expect(guest.getByRole("link", { name: /청국장/ })).toBeVisible();

  await page.getByRole("button", { name: /내리고 저장|작성 중으로 저장/ }).click();
  await expect(page.getByRole("status")).toContainText("손님에게는 보이지 않습니다");
  expect((await request.get("/ko/news/cheonggukjang")).status()).toBe(404);
});

test("잘못 쓴 칸을 알려 주고 쓰던 내용은 남긴다", async ({ page }) => {
  await login(page);
  await page.goto("/admin/news/new");
  await page.getByLabel("제목", { exact: true }).fill("제목만 썼음");
  await page.getByLabel(/^주소/).fill("Bad Slug");
  await page.getByRole("button", { name: "공개하기" }).click();
  await expect(page.getByText("내용을 입력해 주세요.")).toBeVisible();
  await expect(page.getByText("하이픈(-)으로 60자까지")).toBeVisible();
  await expect(page.getByLabel("제목", { exact: true })).toHaveValue("제목만 썼음");
});

test("두 창에서 같은 글을 고치면 나중 창은 덮어쓰지 않는다", async ({ page, context }) => {
  await login(page);
  await page.getByRole("link", { name: /QR로 주문/ }).click();
  await expect(page.getByLabel("제목", { exact: true })).toBeVisible();
  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByLabel("제목", { exact: true }).fill("먼저 고침");
  await other.getByRole("button", { name: "고친 내용 공개" }).click();
  await expect(other.getByRole("status")).toHaveText("공개했습니다.");

  await page.getByLabel("제목", { exact: true }).fill("나중에 고침");
  await page.getByRole("button", { name: "고친 내용 공개" }).click();
  await expect(page.getByRole("status")).toContainText("덮어쓰지 않았습니다");
  await expect(page.getByLabel("제목", { exact: true })).toHaveValue("나중에 고침");
});

test("로그인이 끝난 뒤 저장해도 쓰던 내용을 잃지 않는다", async ({ page, context }) => {
  await login(page);
  await page.goto("/admin/news/new");
  await page.getByLabel("제목", { exact: true }).fill("오래 쓴 글");
  await page.getByLabel("내용", { exact: true }).fill("내용");
  await page.getByLabel(/^주소/).fill("long-post");
  await context.clearCookies();
  await page.getByRole("button", { name: "공개하기" }).click();
  await expect(page.getByRole("status")).toContainText("로그인이 끝났습니다");
  await expect(page.getByLabel("제목", { exact: true })).toHaveValue("오래 쓴 글");
});

test("품절과 가격을 바꾸면 홈페이지 메뉴가 바로 바뀐다", async ({ page }) => {
  await login(page);
  await page.goto("/admin/menu");
  const row = page.getByRole("form", { name: "비빔밥" });
  await row.getByLabel("품절").check();
  await row.getByRole("button", { name: "저장" }).click();
  await expect(row.getByRole("status")).toHaveText("저장했습니다.");
  await page.goto("/ko/menu");
  await expect(page.getByRole("listitem").filter({ hasText: "비빔밥" })).toContainText("품절");
});

test("서버가 멈춰도 만들어 둔 페이지는 열리고, 관리 화면은 저장 실패를 알린다", async ({ page, request }) => {
  expect((await request.get("/ko/menu")).status()).toBe(200); // 한 번 만들어 둔다
  await login(page);
  await page.goto("/admin/news/new");
  await page.getByLabel("제목", { exact: true }).fill("장애 중 저장");
  await page.getByLabel("내용", { exact: true }).fill("내용");
  await page.getByLabel(/^주소/).fill("down");
  await request.get(`${BACKEND}/__down`);
  await page.getByRole("button", { name: "공개하기" }).click();
  await expect(page.getByRole("status")).toContainText("서버에 연결하지 못했습니다");
  expect((await request.get("/ko/menu")).status()).toBe(200);
});

test("정리 주소는 비밀값 없이 부를 수 없다", async ({ request }) => {
  expect((await request.get("/api/cron/reset")).status()).toBe(401);
  expect((await request.get("/api/cron/reset", { headers: { authorization: "Bearer wrong" } })).status()).toBe(401);
});

// ---------- Gemini 1차 검토에서 찾은 것 ----------
test("언어가 없는 이상한 주소도 500이 아니라 404", async ({ request }) => {
  for (const path of ["/admin2", "/api/foo", "/foo/bar.png", "/sitemap.xml"]) expect((await request.get(path)).status(), path).toBe(404);
  expect((await request.get("/robots.txt")).status()).toBe(200);
});

test("글을 저장한 뒤 새 소식 쓰기를 다시 열면 빈 칸이고, 이름표가 보이는 칸을 가리킨다", async ({ page }) => {
  await login(page);
  const title = page.getByRole("textbox", { name: "제목", exact: true }); // 숨어 있는 이전 화면은 세지 않는다
  await page.getByRole("link", { name: "새 소식 쓰기" }).click();
  await title.fill("첫 글");
  await page.getByLabel("내용", { exact: true }).fill("내용");
  await page.getByLabel(/^주소/).fill("first-post");
  await page.getByRole("button", { name: "작성 중으로 저장" }).click();
  await expect(page).toHaveURL(/\/admin\/news\/[0-9a-f-]{36}$/);
  await expect(title).toHaveValue("첫 글");
  await page.getByText("제목", { exact: true }).filter({ visible: true }).first().click();
  await expect(title).toBeFocused();
  await page.getByRole("link", { name: "소식", exact: true }).click();
  await page.getByRole("link", { name: "새 소식 쓰기" }).click();
  await expect(page).toHaveURL(/\/new$/);
  await expect(title).toHaveValue("");
});

test("다른 곳에서 바뀐 가격을 품절만 바꾸면서 되돌리지 않는다", async ({ page, request }) => {
  await login(page);
  await page.goto("/admin/menu");
  const row = page.getByRole("form", { name: "김치찌개" });
  await expect(row.getByRole("textbox")).toHaveValue("9000");
  // 그사이 테이블오더 앱에서 가격을 올렸다
  await request.patch(`${BACKEND}/api/menu?id=kimchi-jjigae`, { headers: { authorization: "Bearer owner-token" }, data: { price: 9900 } });
  await row.getByRole("checkbox").check();
  await row.getByRole("button").click();
  await expect(row.getByRole("status")).toHaveText("저장했습니다.");
  const menu = await (await request.get(`${BACKEND}/api/menu`)).json();
  expect(menu.items[0]).toMatchObject({ price: 9900, isSoldOut: true });
  await expect(row.getByRole("textbox")).toHaveValue("9900"); // 화면도 새 가격으로 맞춰진다
});

test("영어 칸을 보고 있어도 한국어 칸의 오류를 볼 수 있다", async ({ page }) => {
  await login(page);
  await page.goto("/admin/news/new");
  await page.getByLabel(/^주소/).fill("only-slug");
  await page.getByRole("button", { name: "영어" }).click();
  await page.getByRole("button", { name: "공개하기" }).click();
  await expect(page.getByText("제목을 입력해 주세요.")).toBeVisible();
});

test("저장하는 순간 인터넷이 끊겨도 쓰던 글이 남는다", async ({ page, context }) => {
  await login(page);
  await page.goto("/admin/news/new");
  await page.getByLabel("제목", { exact: true }).fill("끊긴 글");
  await page.getByLabel("내용", { exact: true }).fill("내용");
  await page.getByLabel(/^주소/).fill("offline");
  await context.setOffline(true);
  await page.getByRole("button", { name: "공개하기" }).click();
  await expect(page.getByRole("status")).toContainText("저장하지 못했습니다");
  await expect(page.getByLabel("제목", { exact: true })).toHaveValue("끊긴 글");
});

test("망가진 쿠키나 끝난 로그인은 로그인 화면으로 보낸다", async ({ page, context, baseURL }) => {
  for (const value of ["expired", "%0Abad", "other-token"]) {
    await context.addCookies([{ name: "owner_token", value, url: `${baseURL}/admin` }]);
    await page.goto("/admin");
    await expect(page, value).toHaveURL(/\/admin\/login$/);
    await context.clearCookies();
  }
});

test("로그인이 끝난 뒤 되돌리기를 누르면 로그인 화면으로 간다", async ({ page, context }) => {
  await login(page);
  await context.clearCookies();
  page.on("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "처음 상태로 되돌리기" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
});

test("새벽 정리 직후 첫 방문자도 정리된 화면을 본다", async ({ page, request }) => {
  await login(page);
  await page.getByRole("link", { name: /1월 1일은/ }).click();
  await page.getByLabel("제목", { exact: true }).fill("장난 글");
  await page.getByRole("button", { name: "고친 내용 공개" }).click();
  await expect(page.getByRole("status")).toHaveText("공개했습니다.");
  expect(await (await request.get("/ko/news")).text()).toContain("장난 글");
  await request.get("/api/cron/reset", { headers: { authorization: "Bearer dev-secret" } });
  expect(await (await request.get("/ko/news")).text()).not.toContain("장난 글");
});

test("체험 로그인이 몰리면 잠시 뒤 다시 하라고 알린다", async ({ page, request }) => {
  await request.get(`${BACKEND}/__login-busy`);
  await page.goto("/admin/login");
  await page.getByRole("button", { name: "체험 로그인" }).click();
  await expect(page.getByRole("status")).toContainText("1분 뒤");
});
