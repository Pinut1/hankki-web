import { defineConfig, devices } from "@playwright/test";

const BACKEND = "http://127.0.0.1:4010";
const env = { SUPABASE_URL: BACKEND, TABLE_ORDER_URL: BACKEND, SUPABASE_ANON_KEY: "anon-key", CRON_SECRET: "dev-secret" };

// 배포와 같은 프로덕션 빌드를 가짜 서버에 붙여 확인한다. 시나리오가 같은 DB를 쓰므로 순서대로 돌린다.
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 20_000,
  use: { baseURL: "http://localhost:3100", locale: "ko-KR", channel: process.env.CI ? undefined : "chrome", trace: "retain-on-failure" },
  projects: [{ name: "chrome", use: { ...devices["Desktop Chrome"], locale: "ko-KR", channel: process.env.CI ? undefined : "chrome" } }],
  webServer: [
    { command: "npx tsx dev/fake-backend.ts", url: `${BACKEND}/api/menu`, reuseExistingServer: false },
    // 빌드할 때 메뉴와 소식을 읽으므로 가짜 서버가 뜬 다음에 빌드한다
    { command: "npm run build && npx next start -p 3100", url: "http://localhost:3100/ko", env, timeout: 120_000, reuseExistingServer: false },
  ],
});
