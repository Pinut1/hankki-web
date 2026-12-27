import Link from "next/link";
import { Suspense } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { fetchAllNews } from "@/lib/backend";
import { formatDate } from "@/lib/i18n";
import { requireOwner } from "@/lib/session";
import { logout, resetNews } from "./actions";

export default function AdminHome() {
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-semibold">소식</h1>
        <Link href="/admin/news/new" className="btn btn-brand">새 소식 쓰기</Link>
      </div>
      <Suspense fallback={<p className="mt-8 text-soft">불러오는 중</p>}><NewsTable /></Suspense>
    </>
  );
}

async function NewsTable() {
  const { token, store } = await requireOwner();
  const posts = await fetchAllNews(token, store);
  return (
    <>
      {posts.length === 0 && <p className="mt-8 text-soft">아직 쓴 소식이 없습니다.</p>}
      <ul className="mt-6 divide-y divide-line border-y border-line">
        {posts.map((p) => (
          <li key={p.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-4">
            <span className={`w-16 text-sm ${p.status === "published" ? "text-brand" : "text-soft"}`}>{p.status === "published" ? "공개" : "작성 중"}</span>
            <Link href={`/admin/news/${p.id}`} className="mr-auto font-medium hover:text-brand">{p.title_ko}</Link>
            {!p.title_en && <span className="text-sm text-soft">영어 없음</span>}
            <span className="text-sm text-soft">{formatDate(p.updated_at, "ko")} 수정</span>
          </li>
        ))}
      </ul>
      <div className="mt-10 flex flex-wrap gap-3">
        <form action={resetNews}><ConfirmButton question="소식을 모두 지우고 처음 상태로 되돌릴까요?">처음 상태로 되돌리기</ConfirmButton></form>
        <form action={logout}><button className="btn">로그아웃</button></form>
      </div>
    </>
  );
}
