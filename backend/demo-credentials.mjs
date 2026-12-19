import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const file = new URL('../.env.demo-admin.local', import.meta.url);
export async function demoAdminPassword() {
  let value;
  try { value = (await readFile(file, 'utf8')).trim(); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    try { await writeFile(file, randomBytes(18).toString('base64url') + '\n', { flag: 'wx', mode: 0o600 }); }
    catch (creation) { if (creation.code !== 'EEXIST') throw creation; }
    value = (await readFile(file, 'utf8')).trim();
  }
  if (!/^[A-Za-z0-9_-]{24}$/.test(value)) throw new Error('Yerel demo parola dosyası geçersiz.');
  return value;
}
