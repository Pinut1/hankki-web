import { describe, expect, test } from "vitest";
import { parseNewsInput } from "../src/lib/news-input";

const form = (over: Record<string, string> = {}) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ slug: "a-b", title_ko: "제목", body_ko: "내용", title_en: "", body_en: "", status: "draft", ...over })) f.set(k, v);
  return f;
};
const errorsOf = (over: Record<string, string>) => {
  const r = parseNewsInput(form(over));
  return "errors" in r ? Object.keys(r.errors) : [];
};

describe("소식 입력 확인", () => {
  test("영어를 비우면 null로 저장한다", () => {
    expect(parseNewsInput(form())).toEqual({
      input: { slug: "a-b", title_ko: "제목", body_ko: "내용", title_en: null, body_en: null, status: "draft" },
    });
  });
  test("CRLF 줄바꿈을 LF로 맞춘다", () => {
    const r = parseNewsInput(form({ body_ko: "한 줄\r\n\r\n두 줄" }));
    expect("input" in r && r.input.body_ko).toBe("한 줄\n\n두 줄");
  });
  test.each([
    [{ slug: "한글" }, "slug"], [{ slug: "A" }, "slug"], [{ slug: "a--b" }, "slug"], [{ slug: "../x" }, "slug"],
    [{ title_ko: "   " }, "title_ko"], [{ title_ko: "가".repeat(81) }, "title_ko"], [{ body_ko: "가".repeat(4001) }, "body_ko"],
    [{ title_en: "Hi" }, "body_en"], [{ body_en: "Hi" }, "title_en"], [{ status: "deleted" }, "status"],
  ])("%o → %s 오류", (over, field) => {
    expect(errorsOf(over)).toEqual([field]);
  });
  test("이모지도 한 글자로 센다 (DB의 length와 같게)", () => {
    expect(errorsOf({ title_ko: "🍲".repeat(80) })).toEqual([]);
  });
});
