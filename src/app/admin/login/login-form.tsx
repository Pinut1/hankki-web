"use client";
import { useActionState } from "react";
import { login } from "../actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(login, {});
  return (
    <form action={action} className="mt-8">
      <button className="btn btn-brand" disabled={pending}>{pending ? "들어가는 중" : "체험 로그인"}</button>
      <p role="status" className="mt-4 text-danger">{state.message}</p>
    </form>
  );
}
