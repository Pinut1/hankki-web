import Link from "next/link";
import { lang as langParam } from "next/root-params";
import { dict } from "@/lib/i18n";
import type { Lang } from "@/lib/types";

export default async function NotFound() {
  const lang = (await langParam()) as Lang;
  return (
    <>
      <h1 className="font-sign text-3xl">{dict[lang].notFound}</h1>
      <p className="mt-6"><Link href={`/${lang}`} className="link">{dict[lang].home}</Link></p>
    </>
  );
}
