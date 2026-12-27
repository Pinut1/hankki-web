import Link from "next/link";
import { dict } from "@/lib/i18n";
import { langOrDefault } from "@/lib/lang";

export default async function NotFound() {
  const lang = await langOrDefault();
  return (
    <>
      <h1 className="font-sign text-3xl">{dict[lang].notFound}</h1>
      <p className="mt-6"><Link href={`/${lang}`} className="link">{dict[lang].home}</Link></p>
    </>
  );
}
