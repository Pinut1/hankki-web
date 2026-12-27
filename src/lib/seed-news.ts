import type { SeedPost } from "./backend";

/** 데모 소식. 사장님 화면의 "처음 상태로"와 매일 새벽 정리가 이 내용으로 되돌린다. */
export const seedNews: SeedPost[] = [
  {
    slug: "winter-doenjang",
    title_ko: "겨울 동안 된장찌개에 냉이가 들어갑니다",
    body_ko: "날이 추워져서 된장찌개에 냉이를 조금 넣기 시작했습니다. 가격은 그대로입니다.\n\n냉이 향이 싫으시면 주문하실 때 빼 달라고 말씀해 주세요.",
    title_en: "Shepherd's purse in our doenjang stew this winter",
    body_en: "We have started adding a little naengi (shepherd's purse) to the soybean paste stew for the cold months. The price has not changed.\n\nIf you would rather have it without, just tell us when you order.",
    status: "published",
    published_at: "2026-12-14T02:00:00Z",
  },
  {
    slug: "qr-order",
    title_ko: "테이블에서 QR로 주문하실 수 있습니다",
    body_ko: "테이블에 붙은 QR을 휴대폰으로 찍으면 메뉴가 열립니다. 한국어, 영어, 베트남어로 볼 수 있고 주문은 주방에 바로 들어갑니다.\n\n직접 말씀하셔도 물론 괜찮습니다.",
    title_en: "You can now order by QR at your table",
    body_en: "Scan the QR code on your table to open the menu in Korean, English or Vietnamese. Your order goes straight to the kitchen.\n\nOrdering in person is still fine, of course.",
    status: "published",
    published_at: "2026-12-18T02:00:00Z",
  },
  {
    slug: "new-year-hours",
    title_ko: "1월 1일은 쉽니다",
    body_ko: "새해 첫날은 하루 쉬고 1월 2일 점심부터 다시 엽니다.\n\n새해 복 많이 받으세요.",
    title_en: null,
    body_en: null,
    status: "published",
    published_at: "2026-12-26T02:00:00Z",
  },
  {
    slug: "group-booking",
    title_ko: "단체 예약 안내 (작성 중)",
    body_ko: "8명 이상 오시면 하루 전에 연락 주세요.",
    title_en: null,
    body_en: null,
    status: "draft",
    published_at: null,
  },
];
