import { exec } from 'child_process';
import { promisify } from 'util';
const execAsync = promisify(exec);

export function isTermux() {
  return !!process.env.TERMUX_VERSION || (process.env.PREFIX || '').includes('com.termux');
}

export async function openBrowser(url) {
  let cmd;
  if (isTermux()) cmd = `termux-open-url ${JSON.stringify(url)}`;
  else if (process.platform === 'darwin') cmd = `open ${JSON.stringify(url)}`;
  else if (process.platform === 'win32') cmd = `cmd /c start "" ${JSON.stringify(url)}`;
  else cmd = `xdg-open ${JSON.stringify(url)}`;
  try {
    await execAsync(cmd, { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}
