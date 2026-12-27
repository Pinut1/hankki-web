import { notFound } from "next/navigation";

// /ko/아무거나 → 언어에 맞는 404 화면
export const ensureStatic = "navigation";
export const generateStaticParams = () => [{ rest: ["none"] }];
export default async function CatchAll({ params }: PageProps<"/[lang]/[...rest]">) {
  await params;
  notFound();
}
