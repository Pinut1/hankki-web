"use client";
import { startTransition, useActionState, useState } from "react";
import type { ActionState } from "@/app/admin/actions";

type Item = { id: string; name: string; price: number; isSoldOut: boolean };
type Save = (prev: ActionState, form: FormData) => Promise<ActionState>;

export function MenuItemForm({ item, save }: { item: Item; save: Save }) {
  // base: 이 줄을 마지막으로 서버와 맞췄을 때의 값. 바꾼 것만 저장하려고 들고 있는다.
  const [base, setBase] = useState(item);
  const [price, setPrice] = useState(String(item.price));
  const [soldOut, setSoldOut] = useState(item.isSoldOut);
  const priceChanged = price !== String(base.price);
  const soldOutChanged = soldOut !== base.isSoldOut;

  // 다른 줄을 저장하거나 테이블오더 앱에서 바꿔서 서버 값이 달라지면, 손대지 않은 칸만 새 값으로 맞춘다
  if (item.price !== base.price || item.isSoldOut !== base.isSoldOut) {
    setBase(item);
    if (!priceChanged) setPrice(String(item.price));
    if (!soldOutChanged) setSoldOut(item.isSoldOut);
  }

  const [state, submit, pending] = useActionState(async (prev: ActionState, form: FormData): Promise<ActionState> => {
    try {
      return await save(prev, form);
    } catch {
      return { message: "저장하지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요." };
    }
  }, {});

  const changed = priceChanged || soldOutChanged;
  const message = state.ok && changed ? "" : state.message; // 저장한 뒤 다시 고치면 "저장했습니다"를 지운다
  const errorId = `price-error-${item.id}`;

  return (
    <li>
      <form
        aria-label={item.name}
        className="flex flex-wrap items-center gap-x-5 gap-y-2 py-3"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData();
          if (priceChanged) form.set("price", price);
          if (soldOutChanged) form.set("soldOut", String(soldOut));
          startTransition(() => submit(form));
        }}
      >
        <span className="w-40 font-medium">{item.name}</span>
        <span className="flex items-center gap-2">
          <input aria-label={`${item.name} 가격`} aria-invalid={Boolean(message && !state.ok)} aria-describedby={errorId} inputMode="numeric"
            value={price} onChange={(e) => setPrice(e.target.value)} className="field w-28 text-right tabular-nums" />원
        </span>
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" aria-label={`${item.name} 품절`} checked={soldOut} onChange={(e) => setSoldOut(e.target.checked)} className="size-5 accent-brand" />품절
        </label>
        <button className="btn" disabled={pending}>{pending ? "저장하는 중" : "저장"}</button>
        <span id={errorId} role="status" className={`text-sm ${state.ok ? "text-soft" : "text-danger"}`}>{message}</span>
      </form>
    </li>
  );
}
