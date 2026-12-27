import type { Metadata } from "next";
import { Suspense } from "react";
import { MenuItemForm } from "@/components/menu-item-form";
import { fetchMenu } from "@/lib/backend";
import { requireOwner } from "@/lib/session";
import { saveMenuItem } from "../actions";

export const metadata: Metadata = { title: "메뉴" };

export default function AdminMenu() {
  return (
    <>
      <h1 className="text-2xl font-semibold">메뉴 가격과 품절</h1>
      <p className="mt-3 max-w-prose leading-7 text-soft">
        테이블오더와 같은 메뉴입니다. 여기서 바꾸면 홈페이지와 손님 테이블 화면이 같이 바뀝니다. 이름과 번역은 테이블오더의 메뉴 관리에서 고칩니다.
      </p>
      <Suspense fallback={<p className="mt-8 text-soft">불러오는 중</p>}><Items /></Suspense>
    </>
  );
}

async function Items() {
  await requireOwner();
  const menu = await fetchMenu(); // 관리 화면은 캐시하지 않은 지금 값을 보여 준다
  return (
    <ul className="mt-8 divide-y divide-line border-y border-line">
      {menu.items.map((m) => (
        <MenuItemForm key={m.id} item={{ id: m.id, name: m.name, price: m.price, isSoldOut: m.isSoldOut }} save={saveMenuItem.bind(null, m.id)} />
      ))}
    </ul>
  );
}
