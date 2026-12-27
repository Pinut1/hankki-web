import Link from "next/link";
import { lang as langParam } from "next/root-params";
import { MenuRow } from "@/components/menu-board";
import { getMenu, getNews } from "@/lib/data";
import { dict, formatDate, menuLine, newsText } from "@/lib/i18n";
import type { Lang } from "@/lib/types";

export default async function Home() {
  const lang = (await langParam()) as Lang;
  const t = dict[lang];
  const [menu, news] = await Promise.all([getMenu(), getNews()]);
  const meals = menu.items.filter((m) => m.category === "main" && !m.isSoldOut).slice(0, 4);

  return (
    <>
      <section className="pb-14 pt-8">
        <h1 className="font-sign text-4xl leading-tight sm:text-6xl">{t.tagline}</h1>
        <p className="mt-6 max-w-prose text-lg leading-8 text-soft">{t.intro}</p>
        <p className="mt-8 flex flex-wrap gap-3">
          <Link href={`/${lang}/menu`} className="btn btn-brand">{t.seeMenu}</Link>
          <a href={`https://kimyoungwook-tableorder.vercel.app/?table=5&lang=${lang}`} className="btn">{t.order}</a>
        </p>
      </section>

      <section className="border-t border-line pt-10">
        <h2 className="font-sign text-2xl">{t.today}</h2>
        <ul className="mt-2 divide-y divide-line">
          {meals.map((m) => <MenuRow key={m.id} line={menuLine(m, menu, lang)} soldOut={t.soldOut} />)}
        </ul>
        <p className="mt-4"><Link href={`/${lang}/menu`} className="link">{t.allMenu}</Link></p>
      </section>

      <section className="mt-14 border-t border-line pt-10">
        <h2 className="font-sign text-2xl">{t.news}</h2>
        {news.length === 0 && <p className="mt-4 text-soft">{t.noNews}</p>}
        <ul className="mt-2">
          {news.slice(0, 3).map((p) => {
            const { title, contentLang } = newsText(p, lang);
            return (
              <li key={p.id} className="items-baseline gap-x-6 py-3 sm:flex">
                <time dateTime={p.published_at!} className="block w-36 shrink-0 text-sm text-soft">{formatDate(p.published_at!, lang)}</time>
                <Link href={`/${lang}/news/${p.slug}`} lang={contentLang} className="hover:text-brand">{title}</Link>
              </li>
            );
          })}
        </ul>
        {news.length > 3 && <p className="mt-2"><Link href={`/${lang}/news`} className="link">{t.allNews}</Link></p>}
      </section>
    </>
  );
}
