import type { NewsInput } from "./types";

export type FieldErrors = Partial<Record<keyof NewsInput, string>>;

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** 폼 값을 확인한다. 같은 규칙이 DB(check 제약)에도 있어서 이 함수를 건너뛰어도 잘못된 글은 저장되지 않는다. */
export function parseNewsInput(form: FormData): { input: NewsInput } | { errors: FieldErrors } {
  const read = (key: string) => {
    const v = form.get(key);
    // 브라우저는 textarea 줄바꿈을 CRLF로 보낸다. 글자 수가 화면과 어긋나지 않게 맞춘다.
    return typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim() : "";
  };
  const slug = read("slug");
  const title_ko = read("title_ko");
  const body_ko = read("body_ko");
  const title_en = read("title_en");
  const body_en = read("body_en");
  const status = read("status");

  const errors: FieldErrors = {};
  if (!SLUG.test(slug) || slug.length > 60) errors.slug = "영어 소문자, 숫자, 하이픈(-)으로 60자까지 쓸 수 있습니다.";
  if (!title_ko) errors.title_ko = "제목을 입력해 주세요.";
  else if ([...title_ko].length > 80) errors.title_ko = "제목은 80자까지 쓸 수 있습니다.";
  if (!body_ko) errors.body_ko = "내용을 입력해 주세요.";
  else if ([...body_ko].length > 4000) errors.body_ko = "내용은 4,000자까지 쓸 수 있습니다.";
  if (title_en && !body_en) errors.body_en = "영어 제목을 썼다면 영어 내용도 필요합니다.";
  if (!title_en && body_en) errors.title_en = "영어 내용을 썼다면 영어 제목도 필요합니다.";
  if ([...title_en].length > 120) errors.title_en = "영어 제목은 120자까지 쓸 수 있습니다.";
  if ([...body_en].length > 6000) errors.body_en = "영어 내용은 6,000자까지 쓸 수 있습니다.";
  if (status !== "draft" && status !== "published") errors.status = "저장 방법을 다시 골라 주세요.";

  if (Object.keys(errors).length > 0) return { errors };
  return {
    input: { slug, title_ko, body_ko, title_en: title_en || null, body_en: body_en || null, status: status as NewsInput["status"] },
  };
}
