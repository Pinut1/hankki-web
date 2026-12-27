import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { fetchMenu, fetchPublishedNews } from "./backend";

// 방문자 화면이 읽는 데이터. 두 함수 모두 실패하면 예외를 던진다 — 예외는 캐시되지 않으므로
// 서버가 잠깐 죽어도 마지막으로 만든 페이지가 계속 보인다. (빈 목록으로 바꾸면 빈 화면이 캐시된다)

/** 사장님이 이 사이트에서 고치면 바로, 테이블오더 앱에서 고치면 1분쯤 뒤에 바뀐다 */
export async function getMenu() {
  "use cache";
  cacheLife("minutes");
  cacheTag("menu");
  return fetchMenu();
}

/** 소식은 이 사이트에서만 고치므로 태그로 바로 갱신한다. 시간 갱신은 놓쳤을 때의 안전장치 */
export async function getNews() {
  "use cache";
  cacheLife("hours");
  cacheTag("news");
  return fetchPublishedNews();
}
