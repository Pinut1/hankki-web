import { Gowun_Batang } from "next/font/google";

// 간판과 제목에만 쓴다. 본문은 기기 글꼴을 써서 한글 글꼴 파일을 받지 않아도 바로 읽힌다.
export const gowun = Gowun_Batang({ weight: "700", subsets: ["latin"], variable: "--font-gowun", display: "swap", preload: false });
