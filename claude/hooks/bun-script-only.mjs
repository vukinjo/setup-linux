#!/usr/bin/env bun
// PreToolUse hook for the clickup, gitlab and github agents. Usage in an agent's hook command:
//   bun --no-env-file --config=<claude dir>/bin/bunfig.toml "<claude dir>/hooks/bun-script-only.mjs" <script file name>
// The hook runs in the agent's working folder, so it takes the same two flags as the scripts:
// otherwise a bunfig.toml preload from that folder could change its decision.
// Allows exactly one command:
//   bun --no-env-file --config=<~/.claude/bin/bunfig.toml> <~/.claude/bin/<script>> <args...>
// The script is the agent's fixed read-only API client; it checks its own arguments. Without
// --no-env-file and --config, bun would load a .env (proxy settings) and a bunfig.toml preload
// from the working folder into the process that holds the token. Everything else is denied.
// Exits 2 with the reason to block; exits 0 to defer to the normal permission flow.

import { resolve } from 'node:path';
// The only accepted bin folder is the one next to this hook's folder (<claude dir>/bin), so the
// same hook works in ~/.claude and in a project's .claude.
const BIN = [`${resolve(import.meta.dir, '..', 'bin')}/`];
const SCRIPTS = new Set(['clickup-get.js', 'gitlab-get.js', 'github-get.js']);
// Outside quotes these start expansion, escaping, comments, grouping, redirection, background
// jobs, history or globbing, any of which can make bash run something other than what is parsed.
const UNQUOTED_DENY = /[$`\\#{}()!<>&*?[\]]/;
// Inside double quotes bash still expands or escapes these.
const DOUBLE_QUOTED_DENY = /[$`\\!]/;

function deny(reason) {
  process.stderr.write(`${reason}\n`);
  process.exit(2);
}

// Splits into command segments of words (quotes removed) at `|`, `;`, `&&`, `||` and newlines.
// Returns a reason string instead when the command uses shell syntax this parser does not model.
function parse(command) {
  const segments = [[]];
  let word = null;
  let quote = null;
  const endWord = () => {
    if (word !== null) segments[segments.length - 1].push(word);
    word = null;
  };
  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    if (quote === "'") {
      if (c === "'") quote = null;
      else word += c;
      continue;
    }
    if (quote === '"') {
      if (c === '"') quote = null;
      else if (DOUBLE_QUOTED_DENY.test(c)) return `${c} inside double quotes is not allowed; use single quotes.`;
      else word += c;
      continue;
    }
    if (c === "'" || c === '"') {
      quote = c;
      word ??= '';
      continue;
    }
    if (c === ' ' || c === '\t') {
      endWord();
      continue;
    }
    const two = command.slice(i, i + 2);
    if (two === '&&' || two === '||') {
      endWord();
      segments.push([]);
      i++;
      continue;
    }
    if (c === '|' || c === ';' || c === '\n') {
      endWord();
      segments.push([]);
      continue;
    }
    if (UNQUOTED_DENY.test(c)) return `Unquoted ${c} is not allowed; single-quote the argument.`;
    word = (word ?? '') + c;
  }
  if (quote) return 'Unterminated quote.';
  endWord();
  return segments.filter((s) => s.length);
}

const script = process.argv[2];
if (!SCRIPTS.has(script)) deny(`Hook misconfigured: unknown script ${script ?? '(none)'}.`);
const shape = `bun --no-env-file --config=${BIN[0]}bunfig.toml ${BIN[0]}${script} <args>`;

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => (raw += c));
process.stdin.on('end', () => {
  let command;
  try {
    command = JSON.parse(raw)?.tool_input?.command;
  } catch {
    deny('Hook input is not JSON.');
  }
  if (typeof command !== 'string') deny('Hook input has no command.');

  const segments = parse(command);
  if (typeof segments === 'string') deny(segments);
  if (segments.length !== 1) deny(`Run one command only, with no pipes or chains: ${shape}`);
  const [bun, envFlag, config, path] = segments[0];
  const ok =
    bun === 'bun' &&
    envFlag === '--no-env-file' &&
    BIN.some((b) => config === `--config=${b}bunfig.toml`) &&
    BIN.some((b) => path === `${b}${script}`);
  if (!ok) deny(`Only this command is allowed: ${shape}`);
  process.exit(0);
});
