"use client";

export default function AdminError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <>
      <h1 className="text-2xl font-semibold">서버에 연결하지 못했습니다.</h1>
      <button type="button" className="btn mt-6" onClick={() => retry()}>다시 시도</button>
    </>
  );
}
