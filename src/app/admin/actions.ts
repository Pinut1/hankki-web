"use server";
import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import * as backend from "@/lib/backend";
import { parseNewsInput, type FieldErrors } from "@/lib/news-input";
import { seedNews } from "@/lib/seed-news";
import { clearSession, getOwner, requireOwner, saveSession } from "@/lib/session";

// 서버 액션은 주소만 알면 누구나 부를 수 있는 공개 API와 같다. 그래서 액션마다 로그인을 다시 확인한다.

export type ActionState = {
  message?: string;
  errors?: FieldErrors;
  /** 저장에 성공한 뒤의 버전. 다음 저장은 이 버전을 기준으로 한다 */
  version?: number;
  ok?: boolean;
};

const EXPIRED = "로그인이 끝났습니다. 새 탭에서 다시 로그인한 뒤 저장을 눌러 주세요. 쓰던 내용은 이 화면에 남아 있습니다.";
const UNAVAILABLE = "서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.";

/** 예상한 실패(로그인 끝남, 서버 장애)는 화면에 알리고, 쓰던 내용은 잃지 않게 한다 */
async function guarded(work: (owner: { token: string; store: string }) => Promise<ActionState>): Promise<ActionState> {
  try {
    const owner = await getOwner();
    return owner ? await work(owner) : { message: EXPIRED };
  } catch (e) {
    if (e instanceof backend.AuthExpired) return { message: EXPIRED };
    if (e instanceof backend.BackendError) {
      console.error("[admin]", e.status, e.code, e.message);
      return { message: UNAVAILABLE };
    }
    throw e; // redirect 같은 Next.js 내부 신호는 그대로 둔다
  }
}

export async function login(): Promise<ActionState> {
  try {
    const { token, expiresIn } = await backend.demoLogin();
    await saveSession(token, expiresIn);
  } catch (e) {
    console.error("[login]", (e as Error).message);
    const busy = e instanceof backend.BackendError && e.status === 429;
    return { message: busy ? "로그인 요청이 많습니다. 1분 뒤 다시 눌러 주세요." : UNAVAILABLE };
  }
  redirect("/admin");
}

export async function logout() {
  await clearSession();
  redirect("/admin/login");
}

export async function saveNews(id: string | null, _prev: ActionState, form: FormData): Promise<ActionState> {
  const parsed = parseNewsInput(form);
  if ("errors" in parsed) return { errors: parsed.errors, message: "표시된 칸을 확인해 주세요." };
  const version = Number(form.get("version"));

  let createdId: string | null = null;
  const state = await guarded(async ({ token, store }) => {
    const result = id
      ? await backend.updateNews(token, store, id, Number.isInteger(version) ? version : -1, parsed.input)
      : await backend.createNews(token, store, parsed.input);
    switch (result.kind) {
      case "saved":
        updateTag("news");
        if (!id) createdId = result.post.id;
        return { ok: true, version: result.post.version, message: result.post.status === "published" ? "공개했습니다." : "저장했습니다. 손님에게는 보이지 않습니다." };
      case "slug_taken":
        return { errors: { slug: "이미 쓰고 있는 주소입니다." }, message: "표시된 칸을 확인해 주세요." };
      case "conflict":
        return { message: "다른 화면에서 먼저 고친 글입니다. 덮어쓰지 않았습니다. 내용을 복사해 두고 새로고침해 주세요." };
      case "gone":
        return { message: "이미 지워진 글입니다." };
      case "limit":
        return { message: "소식은 30개까지 쓸 수 있습니다. 지난 글을 지워 주세요." };
    }
  });
  if (createdId) redirect(`/admin/news/${createdId}`);
  return state;
}

/** 입력하던 내용이 없는 버튼용. 로그인이 끝났으면 바로 로그인 화면으로 보낸다 */
async function orLogin<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (e) {
    if (e instanceof backend.AuthExpired) redirect("/admin/login");
    throw e;
  }
}

export async function removeNews(id: string) {
  const { token, store } = await requireOwner();
  await orLogin(backend.deleteNews(token, store, id));
  updateTag("news");
  redirect("/admin");
}

export async function resetNews() {
  const { token, store } = await requireOwner();
  await orLogin(backend.replaceNews(token, store, seedNews));
  updateTag("news");
  redirect("/admin");
}

export async function saveMenuItem(id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  // 화면에서 바꾼 것만 온다. 품절만 바꿨는데 화면에 남아 있던 옛 가격까지 저장하지 않기 위해서다.
  const patch: { price?: number; isSoldOut?: boolean } = {};
  if (form.has("price")) {
    const price = Number(form.get("price"));
    if (!Number.isInteger(price) || price < 100 || price > 1_000_000) return { message: "가격은 100원부터 1,000,000원까지 숫자로 써 주세요." };
    patch.price = price;
  }
  if (form.has("soldOut")) patch.isSoldOut = form.get("soldOut") === "true";
  if (Object.keys(patch).length === 0) return { message: "바꾼 내용이 없습니다." };
  return guarded(async ({ token }) => {
    await backend.patchMenuItem(token, id, patch);
    updateTag("menu");
    return { ok: true, message: "저장했습니다." };
  });
}
