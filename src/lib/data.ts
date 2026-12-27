import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { fetchMenu, fetchPublishedNews } from "./backend";

// 방문자 화면이 읽는 데이터. 두 함수 모두 실패하면 예외를 던진다 — 예외는 캐시되지 않으므로
// 서버가 잠깐 죽어도 마지막으로 만든 페이지가 계속 보인다. (빈 목록으로 바꾸면 빈 화면이 캐시된다)
// expire를 30일로 둔다. 기본 프로필("minutes")은 1시간 동안 방문이 없으면 옛 페이지를 버려서, 그때 서버가 죽어 있으면 오류가 보인다.
const DAY = 86_400;

/** 이 사이트에서 고치면 바로 바뀐다. 테이블오더 앱에서 고치면 1분이 지난 뒤 첫 방문이 갱신을 시작한다 */
export async function getMenu() {
  "use cache";
  cacheLife({ stale: 60, revalidate: 60, expire: 30 * DAY });
  cacheTag("menu");
  return fetchMenu();
}

/** 소식은 이 사이트에서만 고치므로 태그로 바로 갱신한다. 시간 갱신은 놓쳤을 때의 안전장치 */
export async function getNews() {
  "use cache";
  cacheLife({ stale: 60, revalidate: 3600, expire: 30 * DAY });
  cacheTag("news");
  return fetchPublishedNews();
}
