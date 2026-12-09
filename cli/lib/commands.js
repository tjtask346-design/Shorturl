import readline from 'readline/promises';
import { stdin, stdout } from 'process';
import { readConfig, writeConfig, clearConfig, CONFIG_FILE } from './config.js';
import { validateRefreshToken } from './auth.js';
import { apiFetch } from './api.js';
import { openBrowser } from './open.js';
import { colors } from './colors.js';

// ─── login ─────────────────────────────────────────
export async function loginCommand() {
  const cfg = await readConfig();
  const url = `${cfg.webBase}/cli-auth.html`;

  console.log('');
  console.log(colors.bold('ShortLinx CLI — Sign in'));
  console.log('');
  console.log('Opening your browser to sign in with Google…');
  console.log(colors.dim('If it doesn\'t open, visit:'));
  console.log('  ' + colors.cyan(url));
  console.log('');

  const opened = await openBrowser(url);
  if (!opened) {
    console.log(colors.yellow('⚠  Could not open browser automatically. Open the URL above manually.'));
    console.log('');
  }

  console.log('On the page: click "Continue with Google" → copy the refresh token →');
  console.log('paste it here.');
  console.log('');

  const rl = readline.createInterface({ input: stdin, output: stdout });
  const token = (await rl.question('Paste refresh token: ')).trim();
  rl.close();

  if (!token) {
    console.log(colors.red('✗ No token provided. Aborted.'));
    process.exit(1);
  }

  console.log('');
  console.log('Validating…');
  const result = await validateRefreshToken(token, cfg.firebaseApiKey);
  if (!result.ok) {
    console.log(colors.red(`✗ Invalid token: ${result.error}`));
    process.exit(1);
  }

  await writeConfig({ ...cfg, refreshToken: token });
  console.log(colors.green('✓ Logged in!'));
  console.log(colors.dim('  Try: shortlinx whoami'));
}

// ─── logout ────────────────────────────────────────
export async function logoutCommand() {
  await clearConfig();
  console.log(colors.green('✓ Logged out.'));
  console.log(colors.dim(`  Cleared: ${CONFIG_FILE}`));
}

// ─── whoami ────────────────────────────────────────
export async function whoamiCommand() {
  const res = await apiFetch('/api/auth/me');
  if (!res.ok) {
    if (res.status === 401) {
      console.log(colors.red('✗ Not logged in or session expired.'));
      console.log('  Run: shortlinx login');
      process.exit(1);
    }
    console.log(colors.red(`✗ API error: ${res.status}`));
    process.exit(1);
  }
  const me = await res.json();
  console.log('');
  console.log(colors.bold('Signed in as:'));
  console.log(`  Name:  ${me.name || colors.dim('(not set)')}`);
  console.log(`  Email: ${me.email}`);
  console.log(`  UID:   ${colors.dim(me.userId)}`);
  console.log('');
}

// ─── shorten ───────────────────────────────────────
export async function shortenCommand(url, opts) {
  const body = { url };
  if (opts.alias) body.customAlias = opts.alias.toLowerCase();

  console.log('');
  console.log(colors.dim('Creating short link…'));
  const res = await apiFetch('/api/links/create', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  const data = await res.json();

  if (!res.ok) {
    if (res.status === 401) {
      console.log(colors.red('✗ Not logged in. Run: shortlinx login'));
      process.exit(1);
    }
    console.log(colors.red(`✗ ${data.error || 'Failed to create link'}`));
    process.exit(1);
  }

  console.log('');
  console.log(colors.green('✓ Short link created'));
  console.log('');
  console.log('  ' + colors.bold(colors.cyan(data.shortUrl)));
  console.log('');
  console.log(colors.dim(`  Original: ${url}`));
  console.log(colors.dim(`  Code:     ${data.code}`));
  console.log('');
}

// ─── list ──────────────────────────────────────────
export async function listCommand(opts) {
  const page = parseInt(opts.page, 10) || 1;
  const limit = parseInt(opts.limit, 10) || 20;
  const res = await apiFetch(`/api/links?page=${page}&limit=${limit}`);
  if (!res.ok) {
    if (res.status === 401) {
      console.log(colors.red('✗ Not logged in. Run: shortlinx login'));
      process.exit(1);
    }
    console.log(colors.red(`✗ API error: ${res.status}`));
    process.exit(1);
  }
  const data = await res.json();
  if (!data.links.length) {
    console.log('');
    console.log(colors.dim('No links yet. Create one: shortlinx shorten <url>'));
    console.log('');
    return;
  }
  console.log('');
  console.log(colors.bold(`Your links (page ${data.page}/${data.totalPages}, ${data.total} total)`));
  console.log('');
  for (const l of data.links) {
    const status = l.isActive ? colors.green('● active') : colors.red('○ disabled');
    console.log(`  ${colors.cyan(l.shortUrl)}  ${status}  ${colors.bold(l.clicks)} clicks`);
    console.log(colors.dim(`    → ${l.url}`));
    console.log(colors.dim(`    id: ${l.id}  •  ${new Date(l.createdAt).toLocaleDateString()}`));
    console.log('');
  }
  if (data.totalPages > 1) {
    console.log(colors.dim(`  Page ${page}/${data.totalPages}. Use --page N.`));
    console.log('');
  }
}

// ─── delete ────────────────────────────────────────
export async function deleteCommand(id, opts) {
  if (!opts.yes) {
    const rl = readline.createInterface({ input: stdin, output: stdout });
    const ans = await rl.question(`Delete ${colors.cyan(id)}? Cannot be undone. (y/N) `);
    rl.close();
    if (ans.trim().toLowerCase() !== 'y') {
      console.log(colors.dim('Cancelled.'));
      return;
    }
  }
  const res = await apiFetch(`/api/links/${id}`, { method: 'DELETE' });
  if (!res.ok) {
    if (res.status === 401) { console.log(colors.red('✗ Not logged in.')); process.exit(1); }
    if (res.status === 404) { console.log(colors.red('✗ Not found.')); process.exit(1); }
    console.log(colors.red(`✗ Delete failed: ${res.status}`));
    process.exit(1);
  }
  console.log(colors.green('✓ Deleted.'));
}

// ─── toggle ────────────────────────────────────────
export async function toggleCommand(id) {
  const get = await apiFetch(`/api/links/${id}`);
  if (!get.ok) {
    if (get.status === 401) { console.log(colors.red('✗ Not logged in.')); process.exit(1); }
    if (get.status === 404) { console.log(colors.red('✗ Not found.')); process.exit(1); }
    console.log(colors.red(`✗ Failed: ${get.status}`));
    process.exit(1);
  }
  const link = await get.json();
  const action = link.isActive ? 'disable' : 'enable';
  const res = await apiFetch(`/api/links/${id}/${action}`, { method: 'POST' });
  if (!res.ok) {
    console.log(colors.red(`✗ ${action} failed: ${res.status}`));
    process.exit(1);
  }
  console.log(colors.green(`✓ Link ${action}d.`));
  console.log(colors.dim(`  ${link.shortUrl}  →  ${link.isActive ? 'disabled' : 'active'}`));
}

// ─── aliases ───────────────────────────────────────
export async function aliasesCommand() {
  const res = await apiFetch('/api/aliases?limit=100');
  if (!res.ok) {
    if (res.status === 401) { console.log(colors.red('✗ Not logged in.')); process.exit(1); }
    console.log(colors.red(`✗ API error: ${res.status}`));
    process.exit(1);
  }
  const data = await res.json();
  if (!data.aliases.length) {
    console.log('');
    console.log(colors.dim('No aliases yet. Create a link to claim one.'));
    console.log('');
    return;
  }
  console.log('');
  console.log(colors.bold(`Your aliases (${data.total} total)`));
  console.log('');
  for (const a of data.aliases) {
    const statusColor = a.status === 'reserved' ? colors.green : colors.gray;
    console.log(`  ${colors.cyan(a.alias)}  ${statusColor(a.status)}  ${a.historyCount} history`);
    if (a.hasPendingTransfer) {
      console.log(colors.yellow(`    ⚠ Transfer pending → ${a.pendingTransferToEmail}`));
    }
  }
  console.log('');
}

// ─── stats ─────────────────────────────────────────
export async function statsCommand(id, opts) {
  const range = opts.range || '30d';
  const res = await apiFetch(`/api/links/${id}/analytics?range=${range}`);
  if (!res.ok) {
    if (res.status === 401) { console.log(colors.red('✗ Not logged in.')); process.exit(1); }
    if (res.status === 404) { console.log(colors.red('✗ Not found.')); process.exit(1); }
    console.log(colors.red(`✗ API error: ${res.status}`));
    process.exit(1);
  }
  const data = await res.json();
  console.log('');
  console.log(colors.bold(`Analytics: ${data.link.shortUrl}`));
  console.log(colors.dim(`Range: ${range}  •  ${data.link.url}`));
  console.log('');
  console.log(`  Total clicks:     ${colors.bold(data.totals.clicks)}`);
  console.log(`  Unique visitors:  ${colors.bold(data.totals.uniqueVisitors)}`);
  console.log('');
  if (data.byDay.length) {
    console.log(colors.dim('  Recent days:'));
    for (const d of data.byDay.slice(-7)) {
      const bar = '▇'.repeat(Math.min(d.count, 20));
      console.log(`    ${d.date}  ${String(d.count).padStart(4)}  ${colors.green(bar)}`);
    }
    console.log('');
  }
  if (data.devices.length) {
    console.log(colors.dim('  Devices:'));
    for (const d of data.devices) console.log(`    ${d.name}: ${d.count}`);
    console.log('');
  }
  if (data.referrers.length) {
    console.log(colors.dim('  Top referrers:'));
    for (const r of data.referrers) console.log(`    ${r.name}: ${r.count}`);
    console.log('');
  }
}
