import type { Lang, NewsPost } from "./types";

export type EditorFields = Record<"slug" | "title_ko" | "body_ko" | "title_en" | "body_en", string>;
export type EditorState = { fields: EditorFields; saved: EditorFields; version: number; tab: Lang };
export type EditorEvent =
  | { type: "edit"; field: keyof EditorFields; value: string }
  | { type: "tab"; tab: Lang }
  | { type: "saved"; version: number; sent: EditorFields };

export function initEditor(post: NewsPost | null): EditorState {
  const fields: EditorFields = {
    slug: post?.slug ?? "", title_ko: post?.title_ko ?? "", body_ko: post?.body_ko ?? "",
    title_en: post?.title_en ?? "", body_en: post?.body_en ?? "",
  };
  return { fields, saved: fields, version: post?.version ?? 0, tab: "ko" };
}

export function editorReducer(s: EditorState, e: EditorEvent): EditorState {
  switch (e.type) {
    case "edit":
      return { ...s, fields: { ...s.fields, [e.field]: e.value } };
    case "tab":
      return { ...s, tab: e.tab };
    case "saved":
      // 저장을 누른 순간의 내용(sent)만 저장된 것이다. 기다리는 동안 더 쓴 글자는 "저장 안 됨"으로 남는다.
      return { ...s, saved: e.sent, version: e.version };
  }
}

export const isDirty = (s: EditorState) =>
  (Object.keys(s.fields) as (keyof EditorFields)[]).some((k) => s.fields[k] !== s.saved[k]);
