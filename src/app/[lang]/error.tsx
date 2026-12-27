"use client";
import { useParams } from "next/navigation";
import { dict } from "@/lib/i18n";

export default function ErrorView({ retry }: { error: unknown; retry: () => void }) {
  const t = dict[useParams().lang === "en" ? "en" : "ko"];
  return (
    <>
      <h1 className="font-sign text-3xl">{t.failed}</h1>
      <button type="button" className="btn mt-6" onClick={() => retry()}>{t.retry}</button>
    </>
  );
}
