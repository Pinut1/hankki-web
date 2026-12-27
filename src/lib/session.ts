import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthExpired, fetchOwnerStore } from "./backend";

const COOKIE = "owner_token";

/** 토큰은 httpOnly 쿠키에만 둔다. 브라우저 자바스크립트에서는 읽을 수 없다. */
export async function saveSession(token: string, expiresIn: number) {
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/admin",
    maxAge: expiresIn,
  });
}

export async function clearSession() {
  (await cookies()).delete({ name: COOKIE, path: "/admin" });
}

/** 로그인한 사장님. 아니면 null */
export async function getOwner(): Promise<{ token: string; store: string } | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token || !/^[\w.-]+$/.test(token)) return null; // JWT에 없는 글자가 섞이면 헤더로 보낼 수 없다
  try {
    const store = await fetchOwnerStore(token);
    return store ? { token, store } : null;
  } catch (e) {
    if (e instanceof AuthExpired) return null;
    throw e;
  }
}

/** 관리 화면용. 로그인하지 않았으면 로그인 화면으로 보낸다 */
export async function requireOwner() {
  return (await getOwner()) ?? redirect("/admin/login");
}
