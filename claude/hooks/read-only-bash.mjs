#!/usr/bin/env bun
// PreToolUse hook for the read-only reviewer agents (rubber-ducky, plan-reviewer). Usage in an agent:
//   bun --no-env-file --config=<claude dir>/bin/bunfig.toml "<claude dir>/hooks/read-only-bash.mjs"
// Allows one plain command: git log|show|diff|grep|blame|status|ls-files|rev-parse, git branch with
// listing flags only, or rg. No pipes, chains, redirects, substitutions or variables.
// Exits 2 with the reason to block; exits 0 to defer to the normal permission flow.

const GIT = new Set(['log', 'show', 'diff', 'grep', 'blame', 'status', 'ls-files', 'rev-parse']);
const BRANCH_FLAGS = new Set(['--list', '-a', '--all', '-r', '--remotes', '-v', '-vv', '--show-current']);
// git options that write a file or run another program
const GIT_DENY = [/^--output(=|$)/, /^-O/, /^--open-files-in-pager/, /^--ext-diff$/];
// rg options that run another program
const RG_DENY = [/^--pre(=|$|-glob)/];
// Outside quotes these start chains, pipes, redirects, substitutions, expansion or escapes.
const UNQUOTED_DENY = /[;&|<>$`\\(){}!\n\r]/;
// Inside double quotes bash still expands or escapes these.
const DOUBLE_QUOTED_DENY = /[$`\\!]/;
const HELP = 'Only read-only git (log, show, diff, grep, blame, status, ls-files, rev-parse, branch --list) or rg, as one command. For a regex with | or $, single-quote it, or use the Grep tool.';

function deny(reason) {
  process.stderr.write(`${reason} ${HELP}\n`);
  process.exit(2);
}

// Splits a command into words (quotes removed). Returns a string with the reason on unsafe syntax.
function words(command) {
  const out = [];
  let word = null;
  let quote = null;
  for (const c of command) {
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
      if (word !== null) out.push(word);
      word = null;
      continue;
    }
    if (UNQUOTED_DENY.test(c)) return `Unquoted ${JSON.stringify(c)} is not allowed.`;
    word = (word ?? '') + c;
  }
  if (quote) return 'Unterminated quote.';
  if (word !== null) out.push(word);
  return out;
}

function check(command) {
  const argv = words(command);
  if (typeof argv === 'string') deny(argv);
  const [cmd, sub, ...rest] = argv;
  if (cmd === 'rg') {
    if (argv.slice(1).some((a) => RG_DENY.some((re) => re.test(a)))) deny('rg --pre runs another program.');
    return;
  }
  if (cmd !== 'git') deny(`${cmd ?? '(empty)'} is not allowed.`);
  if (sub === 'branch') {
    if (rest.some((a) => !BRANCH_FLAGS.has(a))) deny('git branch is allowed only with listing flags.');
    return;
  }
  if (!GIT.has(sub)) deny(`git ${sub ?? ''} is not allowed.`);
  if (rest.some((a) => GIT_DENY.some((re) => re.test(a)))) deny('That git option writes a file or runs another program.');
}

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
  check(command.trim());
  process.exit(0);
});
