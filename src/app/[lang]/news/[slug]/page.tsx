import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { lang as langParam } from "next/root-params";
import { NewsArticle } from "@/components/news-article";
import { getNews } from "@/lib/data";
import { dict, newsText } from "@/lib/i18n";
import type { Lang } from "@/lib/types";

// 빌드 뒤에 새로 쓴 글도 첫 방문에서 완성된 페이지로 만든다. 없는 글은 404 상태 코드로 답한다.
export const ensureStatic = "navigation";

export async function generateStaticParams() {
  const news = await getNews();
  // 공개한 글이 하나도 없어도 빌드가 되어야 한다 (이 주소는 404가 된다)
  return news.length > 0 ? news.map(({ slug }) => ({ slug })) : [{ slug: "none" }];
}

async function findPost(params: PageProps<"/[lang]/news/[slug]">["params"]) {
  const { slug } = await params;
  return (await getNews()).find((p) => p.slug === slug) ?? notFound();
}

export async function generateMetadata({ params }: PageProps<"/[lang]/news/[slug]">): Promise<Metadata> {
  const lang = (await langParam()) as Lang;
  const { title, body } = newsText(await findPost(params), lang);
  return { title, description: body.replace(/\s+/g, " ").slice(0, 120) };
}

export default async function NewsDetail({ params }: PageProps<"/[lang]/news/[slug]">) {
  const lang = (await langParam()) as Lang;
  const post = await findPost(params);
  return (
    <>
      <NewsArticle post={post} lang={lang} />
      <p className="mt-12"><Link href={`/${lang}/news`} className="link">{dict[lang].backToNews}</Link></p>
    </>
  );
}
