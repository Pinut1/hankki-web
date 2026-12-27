import "server-only";
import { notFound } from "next/navigation";
import { lang as langParam } from "next/root-params";
import { isLang, type Lang } from "./types";

/** 주소의 언어. /api/foo처럼 언어가 아닌 값이 들어오면 404 */
export async function currentLang(): Promise<Lang> {
  const lang = await langParam();
  return lang && isLang(lang) ? lang : notFound();
}

/** 404 화면을 그리는 레이아웃용. 언어를 모르면 한국어 */
export async function langOrDefault(): Promise<Lang> {
  const lang = await langParam();
  return lang && isLang(lang) ? lang : "ko";
}
