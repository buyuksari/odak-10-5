import { demoAdminPassword } from './demo-credentials.mjs';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const port = '8813';
const origin = 'http://127.0.0.1:' + port;
const reservation = origin + '/rezervasyon.html';
const geminiPath = new URL('../.env.gemini.local', import.meta.url);
const useGemini = process.env.ODAK_DEMO_PROVIDER !== 'groq' && existsSync(geminiPath);
const groqFile = process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Odak105', '.env.groq.local');
const envFile = useGemini ? '.env.gemini.local' : groqFile;
const hasProfile = envFile && existsSync(envFile);
const mode = useGemini ? 'gemini' : hasProfile ? 'groq' : 'mock';

async function ready() {
  try {
    const response = await fetch(origin + '/api/assistant/status', { signal: AbortSignal.timeout(750) });
    if (!response.ok || (await response.json()).mode !== mode) return false;
    const page = await fetch(reservation, { signal: AbortSignal.timeout(750) });
    return page.ok && (await page.text()).includes('name="odak-reservation-mode" content="database"');
  } catch {
    return false;
  }
}

function openReservation() {
  console.log('Rezervasyon: ' + reservation);
  if (process.env.ODAK_DEMO_NO_BROWSER === '1') return;
  const browser = spawn('cmd.exe', ['/d', '/c', 'start', '""', reservation], { windowsHide: true, stdio: 'ignore' });
  browser.on('error', () => console.error('Tarayıcı otomatik açılamadı. Yukarıdaki bağlantıyı kullan.'));
}

if (await ready()) {
  console.log('Yerel demo hesabı: yonetici@example.invalid / ' + await demoAdminPassword());
  openReservation();
} else {
  console.log('Yerel demo hazırlanıyor. Tarayıcı, sunucu hazır olduğunda açılacak.');
  const env = { ...process.env, ODAK_DEMO_PORT: port, ODAK_AI_PUBLIC_APPROVED: 'false',
    ODAK_AI_MODE: mode, ODAK_AI_PILOT: hasProfile ? 'true' : 'false' };
  delete env.ODAK_GROQ_API_KEY;
  delete env.GEMINI_API_KEY;
  if (!hasProfile) console.log('Groq profil dosyası bulunamadı. Demo yerel taklit sağlayıcıyla açılacak.');
  const child = spawn(process.execPath, [...(hasProfile ? ['--env-file=' + envFile] : []), 'backend/demo.mjs'],
    { env, stdio: 'inherit' });
  let stopped = false;
  child.once('error', () => { stopped = true; process.exitCode = 1; });
  child.once('exit', (code) => { stopped = true; process.exitCode = code ?? 1; });
  while (!stopped) {
    if (await ready()) {
      openReservation();
      break;
    }
    await wait(500);
  }
}
