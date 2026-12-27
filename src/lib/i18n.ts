import type { Lang, Menu, MenuItem, NewsPost } from "./types";

export const dict = {
  ko: {
    name: "한끼식당",
    tagline: "찌개 하나, 밥 한 공기",
    intro: "점심에는 찌개와 정식, 저녁에는 전과 떡볶이를 냅니다. QR 주문 화면은 한국어, 영어, 베트남어로 볼 수 있습니다.",
    menu: "메뉴", news: "소식", home: "처음으로",
    seeMenu: "메뉴 보기", order: "QR 주문 해 보기", today: "오늘의 식사", allMenu: "전체 메뉴", allNews: "소식 모두 보기",
    soldOut: "품절", all: "전체", notSpicy: "안 매운 것만", vegetarian: "채식 메뉴만",
    noMatch: "조건에 맞는 메뉴가 없습니다.", noNews: "아직 올린 소식이 없습니다.", backToNews: "소식 목록",
    koreanOnly: "", demo: "포트폴리오용으로 만든 가상의 식당입니다. 실제로 영업하지 않습니다.",
    notFound: "없는 페이지입니다.", failed: "잠시 불러오지 못했습니다.", retry: "다시 시도", switchLang: "English", owner: "사장님 화면",
    draftTranslation: "",
  },
  en: {
    name: "Hankki Sikdang",
    tagline: "A stew and a bowl of rice",
    intro: "Stews and set meals at lunch, savory pancakes and tteokbokki in the evening. QR ordering at the table works in Korean, English and Vietnamese.",
    menu: "Menu", news: "News", home: "Home",
    seeMenu: "See the menu", order: "Try ordering by QR", today: "Meals", allMenu: "Full menu", allNews: "All news",
    soldOut: "Sold out", all: "All", notSpicy: "Not spicy", vegetarian: "Vegetarian",
    noMatch: "Nothing on the menu matches.", noNews: "No news yet.", backToNews: "All news",
    koreanOnly: "This post is only available in Korean.",
    demo: "This is a fictional restaurant made for a portfolio. It is not open for business.",
    notFound: "Page not found.", failed: "Could not load this right now.", retry: "Try again", switchLang: "한국어", owner: "Owner demo (Korean)",
    draftTranslation: "Some dish names are machine-translated and not yet checked by the owner.",
  },
} as const;

export const CATEGORY_EN: Record<string, string> = { main: "Meals", side: "Sides", drink: "Drinks" };

export const formatPrice = (won: number, lang: Lang) =>
  lang === "ko" ? `${won.toLocaleString("ko-KR")}원` : `₩${won.toLocaleString("en-US")}`;

/** 서버(UTC)와 브라우저의 시간대가 달라도 같은 날짜가 나오게 한국 시간으로 고정한다 */
export const formatDate = (iso: string, lang: Lang) =>
  new Intl.DateTimeFormat(lang === "ko" ? "ko-KR" : "en-US", { dateStyle: "long", timeZone: "Asia/Seoul" }).format(new Date(iso));

export type MenuLine = {
  id: string; category: string; name: string; koreanName: string | null; description: string;
  price: string; tags: string[]; emoji: string; isSoldOut: boolean; unchecked: boolean;
};

/** 한국어 설명이 바뀐 뒤의 옛 번역(stale)은 쓰지 않고 한국어를 보여 준다 */
export function menuLine(item: MenuItem, menu: Menu, lang: Lang): MenuLine {
  const t = lang === "ko" ? undefined : menu.translations[lang]?.[item.id];
  const usable = t && t.status !== "stale" ? t : undefined;
  return {
    id: item.id, category: item.category,
    name: usable?.name ?? item.name,
    koreanName: usable ? item.name : null,
    description: usable?.description ?? item.description,
    price: formatPrice(item.price, lang),
    tags: item.tags, emoji: item.emoji, isSoldOut: item.isSoldOut,
    unchecked: usable?.status === "draft",
  };
}

/** 영어 글이 없으면 한국어 글을 보여 주되 한국어라고 표시한다 */
export function newsText(post: Pick<NewsPost, "title_ko" | "body_ko" | "title_en" | "body_en">, lang: Lang) {
  if (lang === "en" && post.title_en && post.body_en) return { title: post.title_en, body: post.body_en, contentLang: "en" as Lang };
  return { title: post.title_ko, body: post.body_ko, contentLang: "ko" as Lang };
}
