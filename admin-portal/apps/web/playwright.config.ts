import { defineConfig, devices } from '@playwright/test';
import { writeQrVideo } from './e2e/qr-video';

/**
 * Run with `pnpm test:e2e`, which starts the Auth and Firestore emulators around it. The portal is
 * the production build (service worker included), the server is the real media-api, and the camera
 * is Chromium's fake device playing the QR code of a seeded pairing code.
 */
export const PORTAL = 'http://127.0.0.1:4173';
export const SEEDED_SCAN_CODE = 'KQ7R2M';
const API = 'http://127.0.0.1:8787';

const fakeCamera = [
  '--use-fake-device-for-media-stream',
  `--use-file-for-fake-video-capture=${writeQrVideo(`${PORTAL}/pair/${SEEDED_SCAN_CODE}`)}`,
];

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.ts',
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  use: { baseURL: PORTAL, trace: 'off' },
  projects: [
    {
      // The camera permission prompt is auto-accepted.
      name: 'camera',
      testIgnore: 'refusal.spec.ts',
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chromium',
        launchOptions: { args: [...fakeCamera, '--use-fake-ui-for-media-stream'] },
      },
    },
    {
      // Without the auto-accept flag, headless Chromium dismisses the prompt: a real refusal.
      name: 'refused-camera',
      testMatch: 'refusal.spec.ts',
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chromium',
        launchOptions: { args: fakeCamera },
      },
    },
  ],
  webServer: [
    {
      command: 'pnpm exec tsx src/main.ts',
      cwd: '../media-api',
      env: { PORT: '8787', TRUST_PROXY_HOPS: '1' },
      url: `${API}/healthz`,
      reuseExistingServer: false,
    },
    {
      command:
        'pnpm exec vite build --mode emulator && pnpm exec vite preview --mode emulator --host 127.0.0.1 --port 4173 --strictPort',
      env: { QMS_API_PROXY: API },
      url: PORTAL,
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
});
