import Link from "next/link";

export default function NotFound() {
  return (
    <>
      <h1 className="text-2xl font-semibold">없는 소식입니다.</h1>
      <p className="mt-4"><Link href="/admin" className="link">소식 목록</Link></p>
    </>
  );
}
