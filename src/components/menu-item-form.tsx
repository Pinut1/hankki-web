"use client";
import { useActionState, useState } from "react";
import type { ActionState } from "@/app/admin/actions";

type Item = { id: string; name: string; price: number; isSoldOut: boolean };

export function MenuItemForm({ item, save }: { item: Item; save: (prev: ActionState, form: FormData) => Promise<ActionState> }) {
  const [state, action, pending] = useActionState(save, {});
  const [price, setPrice] = useState(String(item.price));
  const [soldOut, setSoldOut] = useState(item.isSoldOut);
  return (
    <li>
      <form action={action} aria-label={item.name} className="flex flex-wrap items-center gap-x-5 gap-y-2 py-3">
        <span className="w-40 font-medium">{item.name}</span>
        <label className="flex items-center gap-2">
          <span className="sr-only">가격</span>
          <input name="price" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} className="field w-28 text-right tabular-nums" />원
        </label>
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" name="soldOut" checked={soldOut} onChange={(e) => setSoldOut(e.target.checked)} className="size-5 accent-brand" />품절
        </label>
        <button className="btn" disabled={pending}>{pending ? "저장하는 중" : "저장"}</button>
        <span role="status" className={`text-sm ${state.ok ? "text-soft" : "text-danger"}`}>{state.message}</span>
      </form>
    </li>
  );
}
