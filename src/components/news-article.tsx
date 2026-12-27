import { dict, formatDate, newsText } from "@/lib/i18n";
import type { Lang, NewsPost } from "@/lib/types";

type Props = {
  post: Pick<NewsPost, "title_ko" | "body_ko" | "title_en" | "body_en" | "published_at">;
  lang: Lang;
  heading?: "h1" | "h2";
};

/** 손님이 보는 글. 관리 화면의 미리보기도 이 컴포넌트를 그대로 쓴다. 본문은 HTML로 해석하지 않는다. */
export function NewsArticle({ post, lang, heading: Heading = "h1" }: Props) {
  const { title, body, contentLang } = newsText(post, lang);
  return (
    <article>
      {contentLang !== lang && <p className="mb-4 border-l-2 border-brand pl-3 text-sm text-soft">{dict[lang].koreanOnly}</p>}
      <Heading lang={contentLang} className="font-sign text-3xl leading-snug">{title}</Heading>
      {post.published_at && <time dateTime={post.published_at} className="mt-2 block text-sm text-soft">{formatDate(post.published_at, lang)}</time>}
      <div lang={contentLang} className="mt-6 max-w-prose space-y-4 leading-8">
        {body.split(/\n{2,}/).map((p, i) => <p key={i} className="whitespace-pre-line">{p}</p>)}
      </div>
    </article>
  );
}
