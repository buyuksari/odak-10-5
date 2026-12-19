import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { access, mkdir, mkdtemp, readFile, rm, writeFile, rename } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { demoServer } from './local.mjs';
import { environment } from './config.mjs';
import { demoAdminPassword } from './demo-credentials.mjs';
import { localProvider } from './admin.mjs';

const url = 'https://get.enterprisedb.com/postgresql/postgresql-17.12-1-windows-x64-binaries.zip';
const root = resolve(tmpdir(), 'odak-local-demo');
const rules = process.argv.includes('--test-rules');
const emailTest = process.argv.includes('--test-email');
const audit = process.argv.includes('--test-audit');
const assistantTest = process.argv.includes('--test-assistant');
const test = assistantTest || audit || emailTest || rules || process.argv.includes('--test');
let run;
let bin;
let pgEnv;
let server;
let config;
const childEnv = { ...process.env };
delete childEnv.ODAK_GROQ_API_KEY;
delete childEnv.GEMINI_API_KEY;
let started = false;
let release;
const stopSignal = new AbortController();
const running = new Promise((done) => { release = done; });
for (const signal of ['SIGINT','SIGTERM','SIGBREAK']) process.once(signal, () => {
  stopSignal.abort();
  release();
});

function command(program, args, env = childEnv, input) {
  return new Promise((done, reject) => {
    const child = spawn(program, args, { env, windowsHide: true,
      stdio: [input === undefined ? 'ignore' : 'pipe', 'inherit', 'inherit'] });
    child.once('error', reject);
    child.once('exit', (code) => code === 0 ? done() : reject(new Error(program + ' çıkış kodu: ' + code)));
    if (input !== undefined) { child.stdin.on('error', reject); child.stdin.end(input); }
  });
}

async function binaries() {
  const cache = join(root,'postgres-17.12');
  const ready = join(cache,'pgsql','bin');
  try { await access(join(ready,'postgres.exe')); return ready; } catch {}
  console.log('İlk çalıştırma: PostgreSQL 17.12 resmî arşivi indiriliyor ve doğrulanıyor.');
  const work = await mkdtemp(join(root,'download-'));
  try {
    const zip = join(work,'postgres.zip');
    const hashPath = join(work,'postgres.sha256');
    await command('curl.exe',['-fLsS','--connect-timeout','15','--max-time','45',url+'.sha256','-o',hashPath]);
    const expected = (await readFile(hashPath,'utf8')).match(/\b[0-9a-f]{64}\b/i)?.[0];
    if (!expected) throw new Error('Resmî SHA-256 alınamadı.');
    await command('curl.exe',['-fLsS','--connect-timeout','15','--max-time','180',url,'-o',zip]);
    stopSignal.signal.throwIfAborted();
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(zip)) hash.update(chunk);
    if (hash.digest('hex') !== expected.toLowerCase()) throw new Error('PostgreSQL arşivi doğrulanamadı.');
    await command('tar.exe',['-xf',zip,'-C',work]);
    await mkdir(cache, { recursive: true });
    try { await rename(join(work,'pgsql'),join(cache,'pgsql')); }
    catch (error) {
      await access(join(ready,'postgres.exe')).catch(() => { throw error; });
    }
    return ready;
  } finally { await clean(work,'download-'); }
}

async function clean(path,prefix) {
  if (dirname(resolve(path)) !== root || !basename(path).startsWith(prefix)) throw new Error('Geçici klasör yolu doğrulanamadı.');
  await rm(path,{ recursive:true,force:true,maxRetries:3,retryDelay:150 });
}

function freePort() {
  const net = createServer();
  return new Promise((done,reject) => {
    net.once('error',reject);
    net.listen(0,'127.0.0.1',() => {
      const port = net.address().port;
      net.close((error) => error ? reject(error) : done(port));
    });
  });
}

function runPg(name,args,input) { return command(join(bin,name+'.exe'),args,pgEnv,input); }

try {
  await mkdir(root,{recursive:true});
  bin = await binaries();
  stopSignal.signal.throwIfAborted();
  run = await mkdtemp(join(root,test ? 'test-' : 'review-'));
  const data = join(run,'data');
  const password = randomBytes(24).toString('hex');
  const authPath = join(run,'pw');
  pgEnv = { ...childEnv, PGHOST:'127.0.0.1', PGPORT:String(await freePort()),
    PGUSER:'odak_demo_owner', PGPASSWORD:password, PGDATABASE:emailTest ? 'odak_test_email' : rules ? 'odak_test_rules' : test ? 'odak_test_f2051' : 'odak_review',
    PGCLIENTENCODING:'UTF8', PATH:bin+';'+process.env.PATH };
  await writeFile(authPath,password+'\n',{ flag:'wx' });
  try {
    await runPg('initdb',['-D',data,'-U',pgEnv.PGUSER,'-A','scram-sha-256','--pwfile='+authPath,'-E','UTF8','--no-locale']);
  } finally { await rm(authPath,{force:true}); }
  await runPg('pg_ctl',['-D',data,'-l',join(run,'postgres.log'),'-o','-h 127.0.0.1 -p '+pgEnv.PGPORT,'-w','start']);
  started = true;
  await runPg('createdb',[pgEnv.PGDATABASE]);
  stopSignal.signal.throwIfAborted();
  if (test && !rules && !emailTest && !audit && !assistantTest) {
    await command('python',['database/tests/run.py'],pgEnv);
    await command(process.execPath,['--test','database/tests/sync-browser.test.mjs'], { ...pgEnv, ODAK_SYNC_OUTPUT: join(run,'sync') });
  } else {
    const { readdir } = await import('node:fs/promises');
    await runPg('psql',['-X','-q','-v','ON_ERROR_STOP=1','-f','database/tests/auth_fixture.sql']);
    for (const file of (await readdir('database/migrations')).filter((name) => name.endsWith('.sql')).sort())
      await runPg('psql',['-X','-q','-v','ON_ERROR_STOP=1','-f',join('database/migrations',file)]);
    await runPg('psql',['-X','-q','-v','ON_ERROR_STOP=1','-f','database/seed.sql']);
    if (rules) await command(process.execPath,['--test','database/tests/booking-rules.test.mjs'],pgEnv);
    else if (emailTest) await command(process.execPath,['--test','database/tests/email-integration.test.mjs'],pgEnv);
    else if (audit) await command(process.execPath,['--test','database/tests/phase-2-audit.test.mjs','database/tests/admin-browser.test.mjs'],
      { ...pgEnv, ODAK_ADMIN_TEST_OUTPUT:join(run,'admin-audit') });
    else if (assistantTest) await command(process.execPath,['--test','database/tests/assistant.test.mjs'],pgEnv);
    else {
    const actor = randomUUID();
    const appPassword = randomBytes(24).toString('hex');
    const demoPassword = await demoAdminPassword();
    const port = Number(process.env.ODAK_DEMO_PORT || 8791);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Geçersiz yerel demo portu.');
    const origin = 'http://127.0.0.1:' + port;
    await runPg('psql',['-X','-q','-v','ON_ERROR_STOP=1'],[
      "create role odak_demo_visitor login password '" + appPassword + "';",
      "create role odak_demo_admin login password '" + appPassword + "';",
      'grant odak_booking_writer to odak_demo_visitor; grant odak_admin_bridge to odak_demo_admin;',
      "insert into auth.users(id) values ('" + actor + "');",
      "insert into odak.admin_memberships(user_id) values ('" + actor + "');",
    ].join('\n'));
    const dbUrl = (user) => 'postgresql://'+user+':'+appPassword+'@127.0.0.1:'+pgEnv.PGPORT+'/'+pgEnv.PGDATABASE;
    const env = { ODAK_API_MODE:'local',ODAK_ALLOWED_ORIGIN:origin,
      ODAK_TOKEN_SECRET:randomBytes(32).toString('hex'),ODAK_DATABASE_URL:dbUrl('odak_demo_visitor'),
      ODAK_ADMIN_DATABASE_URL:dbUrl('odak_demo_admin'),ODAK_LOCAL_ADMIN_EMAIL:'yonetici@example.invalid',
      ODAK_LOCAL_ADMIN_PASSWORD:demoPassword,ODAK_LOCAL_ADMIN_ACTOR:actor };
    config = environment(env);
    server = demoServer(config,localProvider(env), { ...process.env, ODAK_API_MODE:'local' });
    await new Promise((done,reject) => { server.once('error',reject); server.listen(port,'127.0.0.1',done); });
    console.log('\nZiyaretçi: '+origin+'/\nRezervasyon: '+origin+'/rezervasyon.html\nYönetim: '+origin+'/admin/');
    console.log('Yerel demo hesabı: yonetici@example.invalid / '+demoPassword);
    console.log('Durdur ve bu oturumun demo kayıtlarını temizle: Ctrl+C');
    await running;
    }
  }
} catch (error) {
  if (!stopSignal.signal.aborted) {
    console.error(error.code === 'EADDRINUSE' ? 'Seçilen portta bir demo zaten çalışıyor. Önceki pencereyi kontrol et.' : error.message);
    process.exitCode=1;
  }
} finally {
  if (server?.listening) {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
  if (config) await Promise.all([config.booking.end(),config.admin.end()]);
  if (started) {
    try { await runPg('pg_ctl',['-D',join(run,'data'),'-w','-m','fast','stop']); }
    catch { console.error('PostgreSQL kapanamadı. Çalışma klasörü korunuyor: '+run); run=null; }
  }
  if (run) await clean(run,test ? 'test-' : 'review-');
}
