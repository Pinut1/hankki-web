import type { Metadata } from "next";
import Link from "next/link";
import { lang as langParam } from "next/root-params";
import { getNews } from "@/lib/data";
import { dict, formatDate, newsText } from "@/lib/i18n";
import type { Lang } from "@/lib/types";

export async function generateMetadata(): Promise<Metadata> {
  return { title: dict[(await langParam()) as Lang].news };
}

export default async function NewsList() {
  const lang = (await langParam()) as Lang;
  const t = dict[lang];
  const news = await getNews();
  return (
    <>
      <h1 className="font-sign text-4xl">{t.news}</h1>
      {news.length === 0 && <p className="mt-6 text-soft">{t.noNews}</p>}
      <ul className="mt-6 divide-y divide-line">
        {news.map((p) => {
          const { title, body, contentLang } = newsText(p, lang);
          return (
            <li key={p.id} className="py-6">
              <time dateTime={p.published_at!} className="text-sm text-soft">{formatDate(p.published_at!, lang)}</time>
              <h2 lang={contentLang} className="mt-1 text-xl font-semibold">
                <Link href={`/${lang}/news/${p.slug}`} className="hover:text-brand">{title}</Link>
              </h2>
              <p lang={contentLang} className="mt-2 line-clamp-2 text-soft">{body}</p>
            </li>
          );
        })}
      </ul>
    </>
  );
}
