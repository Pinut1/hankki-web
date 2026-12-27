import { timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { demoLogin, replaceNews, STORE_ID } from "@/lib/backend";
import { seedNews } from "@/lib/seed-news";

// 매일 새벽 Vercel Cron이 부른다. 공개 데모라 누가 쓴 글이 오래 남지 않게 처음 상태로 되돌린다.
// 관리자 키 대신 체험 사장님으로 로그인해서, 이 경로로도 우리 매장 글만 바꿀 수 있다.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const { token } = await demoLogin();
    const count = await replaceNews(token, STORE_ID, seedNews);
    revalidateTag("news", "max");
    revalidateTag("menu", "max"); // 테이블오더도 같은 시간대에 메뉴를 되돌린다
    return Response.json({ ok: true, count });
  } catch (e) {
    console.error("[cron]", (e as Error).message);
    return Response.json({ error: "reset_failed" }, { status: 503 });
  }
}
