import type { MetadataRoute } from "next";

// 가상의 식당이라 검색 결과에는 나오지 않게 한다. 막는 일은 페이지의 noindex가 하므로 읽는 것은 허용한다
// (읽지 못하게 막으면 검색 엔진이 noindex도 볼 수 없다).
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/" } };
}
