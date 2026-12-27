"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Lang } from "@/lib/types";

/** 지금 보던 페이지를 그대로 다른 언어로 연다 */
export function LangSwitch({ lang, label }: { lang: Lang; label: string }) {
  const other = lang === "ko" ? "en" : "ko";
  const rest = usePathname().split("/").slice(2).join("/");
  return (
    <Link href={`/${other}${rest ? `/${rest}` : ""}`} hrefLang={other} lang={other} className="text-soft hover:text-ink">
      {label}
    </Link>
  );
}
