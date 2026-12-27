import { NextResponse, type NextRequest } from "next/server";
import { pickLang } from "@/lib/pick-lang";
import { isLang } from "@/lib/types";

/** 주소에 언어가 없으면 브라우저 언어에 맞는 주소로 보낸다 (/menu → /ko/menu) */
export function proxy(request: NextRequest) {
  const url = request.nextUrl.clone();
  if (isLang(url.pathname.split("/")[1])) return;
  url.pathname = `/${pickLang(request.headers.get("accept-language"))}${url.pathname === "/" ? "" : url.pathname}`;
  const res = NextResponse.redirect(url);
  res.headers.set("vary", "Accept-Language");
  return res;
}

export const config = { matcher: ["/((?!_next|api|admin|.*\\.[a-z0-9]+$).*)"] };
