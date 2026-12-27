import { describe, expect, test } from "vitest";
import menuJson from "../dev/menu.json";
import { editorReducer, initEditor, isDirty } from "../src/lib/editor-state";
import { formatDate, menuLine, newsText } from "../src/lib/i18n";
import { pickLang } from "../src/lib/pick-lang";
import type { Menu } from "../src/lib/types";

const menu = menuJson as unknown as Menu;

test.each([
  ["ko-KR,ko;q=0.9,en;q=0.8", "ko"], ["en-US,en;q=0.9", "en"], ["fr,en;q=0.7,ko;q=0.8", "ko"],
  ["en;q=0,ko;q=0.1", "ko"], ["fr-FR", "ko"], ["", "ko"], [null, "ko"], [";;,=,q=x", "ko"],
])("Accept-Language %o → %s", (header, expected) => expect(pickLang(header)).toBe(expected));

describe("메뉴 번역", () => {
  const item = menu.items[0];
  const withStatus = (status: string): Menu => ({ ...menu, translations: { en: { [item.id]: { name: "Kimchi Stew", description: "d", status } } } });
  test("확인된 번역은 영어 이름과 한국어 이름을 같이 보여 준다", () => {
    expect(menuLine(item, withStatus("reviewed"), "en")).toMatchObject({ name: "Kimchi Stew", koreanName: item.name, unchecked: false });
  });
  test("한국어가 바뀐 뒤의 옛 번역은 쓰지 않는다", () => {
    expect(menuLine(item, withStatus("stale"), "en")).toMatchObject({ name: item.name, koreanName: null, description: item.description });
  });
  test("확인 전 번역은 표시가 남는다", () => expect(menuLine(item, withStatus("draft"), "en").unchecked).toBe(true));
});

test("날짜는 한국 시간 기준이다", () => {
  expect(formatDate("2026-12-31T15:30:00Z", "ko")).toBe("2027년 1월 1일");
});

test("영어 글이 없으면 한국어 글과 그 언어를 돌려준다", () => {
  expect(newsText({ title_ko: "가", body_ko: "나", title_en: null, body_en: null }, "en")).toEqual({ title: "가", body: "나", contentLang: "ko" });
});

test("저장을 기다리는 동안 더 쓴 내용은 저장 안 됨으로 남는다", () => {
  let s = editorReducer(initEditor(null), { type: "edit", field: "title_ko", value: "가" });
  const sent = s.fields;
  s = editorReducer(s, { type: "edit", field: "title_ko", value: "가나" });
  s = editorReducer(s, { type: "saved", version: 2, sent });
  expect(s).toMatchObject({ version: 2, fields: { title_ko: "가나" } });
  expect(isDirty(s)).toBe(true);
  expect(isDirty(editorReducer(s, { type: "saved", version: 3, sent: s.fields }))).toBe(false);
});
