import type { Metadata } from "next";
import Link from "next/link";
import { gowun } from "@/lib/fonts";
import "../globals.css";

export const metadata: Metadata = { title: { default: "사장님 화면", template: "%s | 사장님 화면" }, robots: { index: false } };

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <html lang="ko" className={gowun.variable}>
      <body className="mx-auto min-h-dvh max-w-5xl px-5">
        <header className="flex flex-wrap items-baseline gap-x-5 gap-y-2 border-b border-line py-5">
          <Link href="/admin" className="mr-auto font-sign text-xl">한끼식당 사장님 화면</Link>
          <Link href="/admin" className="hover:text-brand">소식</Link>
          <Link href="/admin/menu" className="hover:text-brand">메뉴</Link>
          <Link href="/ko" prefetch={false} className="text-soft hover:text-ink">홈페이지 보기</Link>
        </header>
        <main className="py-10">{children}</main>
      </body>
    </html>
  );
}
