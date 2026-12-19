import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { demoServer } from './local.mjs';
import { environment } from './config.mjs';
import { localProvider } from './admin.mjs';
import { demoAdminPassword } from './demo-credentials.mjs';

const port = 8814;
const pgPort = 55481;
const origin = 'http://127.0.0.1:' + port;
const state = join(process.env.LOCALAPPDATA, 'Odak105', 'persistent-demo');
const data = join(state, 'data');
const bin = join(state, 'pgsql', 'bin');
const stopFile = join(state, 'stop');
const credentialsFile = join(state, 'database.json');
const browser = process.argv.includes('--open');
const envWithoutKeys = { ...process.env };
delete envWithoutKeys.GEMINI_API_KEY;
delete envWithoutKeys.ODAK_GROQ_API_KEY;

function command(exe, args, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(join(bin, exe + '.exe'), args, {
      env: envWithoutKeys, windowsHide: true, stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk) => { output += chunk; });
    child.stderr.resume();
    child.once('error', reject);
    child.once(exe === 'pg_ctl' ? 'exit' : 'close', (code) => {
      child.stdout.destroy();
      code === 0 ? resolve(output) : reject(new Error(exe + ' çıkış kodu: ' + code));
    });
    if (input) { child.stdin.on('error', reject); child.stdin.end(input); }
  });
}

async function ready() {
  try {
    const response = await fetch(origin + '/api/assistant/status', { signal: AbortSignal.timeout(1000) });
    const areas = await fetch(origin + '/api/areas', { signal: AbortSignal.timeout(2000) });
    return response.ok && (await response.json()).mode === 'gemini' &&
      areas.ok && (await areas.json()).areas?.length > 0;
  } catch { return false; }
}

function open() {
  if (!browser) return;
  const child = spawn('cmd.exe', ['/d','/c','start','""',origin + '/'], { windowsHide: true, stdio: 'ignore' });
  child.on('error', () => {});
}

const lock = createServer();
const lockName = '\\\\.\\pipe\\odak105-persistent-' + createHashName(state);
function createHashName(value) {
  return Buffer.from(value.toLowerCase()).toString('base64url');
}
function listen(server, ...args) {
  return new Promise((resolve,reject) => {
    server.once('error',reject);
    server.listen(...args, () => { server.removeListener('error',reject); resolve(); });
  });
}

async function start() {
  if (!process.env.GEMINI_API_KEY) throw new Error('Gemini yerel profili okunamadı.');
  await mkdir(state,{recursive:true});
  try { await listen(lock, lockName); }
  catch (error) {
    if (error.code !== 'EADDRINUSE') throw error;
    if (!browser) return;
    for (let attempt=0; attempt<60; attempt++) {
      if (await ready()) { open(); return; }
      await wait(1000);
    }
    throw new Error('Çalışan demo henüz hazır değil.');
  }

  let server, config, started = false, timer;
  try {
    await unlink(stopFile).catch(error => { if (error.code !== 'ENOENT') throw error; });
    const probe = createServer();
    try { await listen(probe,port,'127.0.0.1'); }
    catch { throw new Error('8814 portu başka bir uygulama tarafından kullanılıyor.'); }
    await new Promise(resolve => probe.close(resolve));
    try { await command('pg_ctl',['-D',data,'status']); started = true; } catch {}
    if (!started) {
      try { await listen(probe,pgPort,'127.0.0.1'); }
      catch { throw new Error('55481 PostgreSQL portu başka bir uygulama tarafından kullanılıyor.'); }
      await new Promise(resolve => probe.close(resolve));
    }
    let credentials;
    try { credentials = JSON.parse(await readFile(credentialsFile,'utf8')); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      credentials = { password:randomBytes(24).toString('hex'), secret:randomBytes(32).toString('hex') };
      const result = await command('postgres',['--single','-D',data,'odak_review'],
        "ALTER ROLE odak_demo_visitor PASSWORD '"+credentials.password+"';\n"+
        "ALTER ROLE odak_demo_admin PASSWORD '"+credentials.password+"';\n"+
        "SELECT 'odak-actor=' || user_id FROM odak.admin_memberships ORDER BY user_id LIMIT 1;\n");
      credentials.actor = result.match(/odak-actor=([0-9a-f-]{36})/)?.[1];
      if (!credentials.actor || !result.includes('odak-actor=')) throw new Error('Mevcut demo yönetici kimliği alınamadı.');
      await writeFile(credentialsFile, JSON.stringify(credentials), {flag:'wx',mode:0o600});
    }
    if (!started) {
      await command('pg_ctl',['-D',data,'-l',join(state,'postgres.log'),'-o','-h 127.0.0.1 -p '+pgPort,'-w','start']);
      started = true;
    }
    const db = (role) => 'postgresql://'+role+':'+credentials.password+'@127.0.0.1:'+pgPort+'/odak_review';
    const env = { ODAK_API_MODE:'local', ODAK_ALLOWED_ORIGIN:origin, ODAK_TOKEN_SECRET:credentials.secret,
      ODAK_DATABASE_URL:db('odak_demo_visitor'), ODAK_ADMIN_DATABASE_URL:db('odak_demo_admin'),
      ODAK_LOCAL_ADMIN_EMAIL:'yonetici@example.invalid', ODAK_LOCAL_ADMIN_PASSWORD:await demoAdminPassword(),
      ODAK_LOCAL_ADMIN_ACTOR:credentials.actor };
    config = environment(env);
    await Promise.all([config.booking.query('select 1'),config.admin.query('select 1')]);
    server = demoServer(config,localProvider(env), { ...process.env, ODAK_API_MODE:'local', ODAK_AI_MODE:'gemini',
      ODAK_AI_PILOT:'true', ODAK_AI_PUBLIC_APPROVED:'false' });
    await listen(server,port,'127.0.0.1');
    if (!await ready()) throw new Error('Rezervasyon API veya Gemini hazır olma kontrolü başarısız.');
    console.log('Odak 10,5 hazır. '+origin+'/');
    open();
    await new Promise(resolve => {
      for (const signal of ['SIGINT','SIGTERM','SIGBREAK']) process.once(signal,resolve);
      timer = setInterval(async () => {
        try { await unlink(stopFile); resolve(); } catch {}
      },500);
    });
  } finally {
    clearInterval(timer);
    if (server?.listening) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    if (config) await Promise.allSettled([config.booking.end(),config.admin.end()]);
    try { if (started) await command('pg_ctl',['-D',data,'-w','-m','fast','stop']); }
    finally { lock.close(); }
  }
}

try {
  if (process.argv.includes('--stop')) await writeFile(stopFile,'stop');
  else await start();
} catch (error) {
  console.error('Odak 10,5 başlatıcı: '+error.message);
  process.exitCode = 1;
}
