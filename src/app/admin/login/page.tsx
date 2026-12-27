import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "로그인" };

export default function LoginPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold">체험 사장님으로 들어가기</h1>
      <p className="mt-3 max-w-prose leading-7 text-soft">
        누구나 써 볼 수 있는 데모 계정입니다. 아이디나 비밀번호는 필요 없습니다. 여기서 바꾼 소식과 메뉴는 홈페이지에 바로 보이고 매일 새벽 처음 상태로 돌아갑니다.
      </p>
      <LoginForm />
    </>
  );
}
