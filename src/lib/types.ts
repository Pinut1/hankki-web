export const LANGS = ["ko", "en"] as const;
export type Lang = (typeof LANGS)[number];
export const isLang = (v: string): v is Lang => (LANGS as readonly string[]).includes(v);

export type NewsStatus = "draft" | "published";

export type NewsPost = {
  id: string;
  slug: string;
  title_ko: string;
  body_ko: string;
  title_en: string | null;
  body_en: string | null;
  status: NewsStatus;
  published_at: string | null;
  updated_at: string;
  version: number;
};

export type NewsInput = Pick<NewsPost, "slug" | "title_ko" | "body_ko" | "title_en" | "body_en" | "status">;

export type MenuItem = {
  id: string;
  category: string;
  name: string;
  description: string;
  price: number;
  tags: string[];
  emoji: string;
  isSoldOut: boolean;
};

export type Menu = {
  store: { id: string; name: string };
  categories: { id: string; name: string }[];
  items: MenuItem[];
  translations: Record<string, Record<string, { name: string; description: string; status: string }>>;
};
