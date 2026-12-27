import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { lang as langParam } from "next/root-params";
import { LangSwitch } from "@/components/lang-switch";
import { gowun } from "@/lib/fonts";
import { dict } from "@/lib/i18n";
import { LANGS, type Lang } from "@/lib/types";
import "../globals.css";

export const generateStaticParams = () => LANGS.map((lang) => ({ lang }));

export async function generateMetadata(): Promise<Metadata> {
  const lang = (await langParam()) as Lang;
  const t = dict[lang];
  return {
    title: { default: t.name, template: `%s | ${t.name}` },
    description: t.intro,
    robots: { index: false }, // 가상의 식당이라 검색에 나오지 않게 한다
  };
}

export default async function LangLayout({ children }: LayoutProps<"/[lang]">) {
  const lang = (await langParam()) as Lang;
  const t = dict[lang];
  return (
    <html lang={lang} className={gowun.variable}>
      <body className="mx-auto flex min-h-dvh max-w-3xl flex-col px-5">
        <header className="flex flex-wrap items-baseline gap-x-6 gap-y-2 py-6">
          <Link href={`/${lang}`} className="mr-auto font-sign text-xl">{t.name}</Link>
          <nav className="flex gap-5">
            <Link href={`/${lang}/menu`} className="hover:text-brand">{t.menu}</Link>
            <Link href={`/${lang}/news`} className="hover:text-brand">{t.news}</Link>
            <Suspense fallback={<span className="text-soft">{t.switchLang}</span>}><LangSwitch lang={lang} label={t.switchLang} /></Suspense>
          </nav>
        </header>
        <main className="flex-1 pb-20 pt-6">{children}</main>
        <footer className="border-t border-line py-8 text-sm text-soft">
          <p>{t.demo}</p>
          <p className="mt-2 flex gap-4">
            <Link className="link" href="/admin" prefetch={false}>{t.owner}</Link>
            <a className="link" href="https://github.com/Pinut1/hankki-web">GitHub</a>
          </p>
        </footer>
      </body>
    </html>
  );
}
