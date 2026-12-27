import type { Metadata } from "next";
import { lang as langParam } from "next/root-params";
import { MenuBoard } from "@/components/menu-board";
import { getMenu } from "@/lib/data";
import { CATEGORY_EN, dict, menuLine } from "@/lib/i18n";
import type { Lang } from "@/lib/types";

export async function generateMetadata(): Promise<Metadata> {
  return { title: dict[(await langParam()) as Lang].menu };
}

export default async function MenuPage() {
  const lang = (await langParam()) as Lang;
  const t = dict[lang];
  const menu = await getMenu();
  const lines = menu.items.map((m) => menuLine(m, menu, lang));
  const categories = menu.categories.map((c) => ({ id: c.id, name: lang === "ko" ? c.name : (CATEGORY_EN[c.id] ?? c.name) }));
  const { all, notSpicy, vegetarian, soldOut, noMatch } = t;
  return (
    <>
      <h1 className="mb-8 font-sign text-4xl">{t.menu}</h1>
      <MenuBoard lines={lines} categories={categories} labels={{ all, notSpicy, vegetarian, soldOut, noMatch }} />
      {lines.some((l) => l.unchecked) && <p className="mt-10 text-sm text-soft">{t.draftTranslation}</p>}
    </>
  );
}
