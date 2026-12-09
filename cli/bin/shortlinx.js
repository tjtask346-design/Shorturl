#!/usr/bin/env node
import { Command } from 'commander';
import {
  loginCommand, logoutCommand, whoamiCommand,
  shortenCommand, listCommand, deleteCommand,
  toggleCommand, aliasesCommand, statsCommand,
} from '../lib/commands.js';

const program = new Command();
program
  .name('shortlinx')
  .description('ShortLinx — CLI for the URL shortener')
  .version('1.0.0');

program.command('login').description('Sign in with Google').action(loginCommand);
program.command('logout').description('Remove saved credentials').action(logoutCommand);
program.command('whoami').description('Show current account').action(whoamiCommand);

program.command('shorten <url>')
  .description('Create a short link')
  .option('-a, --alias <alias>', 'custom alias (lowercase a-z, 0-9, -, 3-40 chars)')
  .action(shortenCommand);

program.command('list')
  .description('List your short links')
  .option('-p, --page <n>', 'page number', '1')
  .option('-l, --limit <n>', 'items per page', '20')
  .action(listCommand);

program.command('delete <id>')
  .description('Delete a link by id')
  .option('-y, --yes', 'skip confirmation')
  .action(deleteCommand);

program.command('toggle <id>')
  .description('Enable or disable a link')
  .action(toggleCommand);

program.command('aliases')
  .description('List your owned aliases')
  .action(aliasesCommand);

program.command('stats <id>')
  .description('Show analytics for a link')
  .option('-r, --range <range>', '7d | 30d | 90d | all', '30d')
  .action(statsCommand);

program.parseAsync().catch((err) => {
  console.error('\x1b[31m✗\x1b[0m', err.message);
  process.exit(1);
});
