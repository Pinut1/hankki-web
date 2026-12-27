"use client";
import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

/** 되돌릴 수 없는 일을 하기 전에 한 번 묻는 버튼 */
export function ConfirmButton({ question, children }: { question: string; children: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn text-danger" disabled={pending} onClick={(e) => { if (!window.confirm(question)) e.preventDefault(); }}>
      {children}
    </button>
  );
}
