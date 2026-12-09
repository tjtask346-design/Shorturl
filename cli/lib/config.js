import fs from 'fs/promises';
import path from 'path';
import os from 'os';

const CONFIG_DIR = path.join(os.homedir(), '.shortlinx');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');

const DEFAULTS = {
  apiBase: process.env.SHORTLINX_API_BASE || 'https://shorturl-whiq.onrender.com',
  webBase: process.env.SHORTLINX_WEB_BASE || 'https://shortlinx.cc.cd',
  firebaseApiKey:
    process.env.SHORTLINX_FIREBASE_KEY ||
    'AIzaSyBtYVWxjS2T5G7I6N75bRZ5QjUa5b-xuiA',
};

export async function readConfig() {
  try {
    const raw = await fs.readFile(CONFIG_FILE, 'utf8');
    return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULTS };
  }
}

export async function writeConfig(cfg) {
  await fs.mkdir(CONFIG_DIR, { recursive: true, mode: 0o700 });
  await fs.writeFile(CONFIG_FILE, JSON.stringify(cfg, null, 2), { mode: 0o600 });
}

export async function clearConfig() {
  try { await fs.unlink(CONFIG_FILE); } catch {}
}

export { CONFIG_FILE, DEFAULTS };
