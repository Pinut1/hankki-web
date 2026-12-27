import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { NewsEditor } from "@/components/news-editor";
import { fetchNewsById } from "@/lib/backend";
import { requireOwner } from "@/lib/session";
import { removeNews, saveNews } from "../../actions";

export const metadata: Metadata = { title: "소식 쓰기" };

export default function EditNews({ params }: PageProps<"/admin/news/[id]">) {
  return <Suspense fallback={<p className="text-soft">불러오는 중</p>}><Editor params={params} /></Suspense>;
}

async function Editor({ params }: Pick<PageProps<"/admin/news/[id]">, "params">) {
  const { id } = await params;
  const { token, store } = await requireOwner();
  if (id === "new") {
    return (
      <>
        <h1 className="mb-6 text-2xl font-semibold">새 소식 쓰기</h1>
        <NewsEditor key="new" post={null} save={saveNews.bind(null, null)} />
      </>
    );
  }
  const post = (await fetchNewsById(token, store, id)) ?? notFound();
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold">소식 고치기</h1>
      <NewsEditor key={post.id} post={post} save={saveNews.bind(null, post.id)} />
      <form action={removeNews.bind(null, post.id)} className="mt-10 border-t border-line pt-6">
        <ConfirmButton question="이 소식을 지울까요? 되돌릴 수 없습니다.">이 소식 지우기</ConfirmButton>
      </form>
    </>
  );
}
