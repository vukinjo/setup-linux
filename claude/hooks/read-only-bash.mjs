#!/usr/bin/env bun
// PreToolUse hook for the read-only reviewer agents (rubber-ducky, plan-reviewer). Usage in an agent:
//   bun --no-env-file --config=<claude dir>/bin/bunfig.toml "<claude dir>/hooks/read-only-bash.mjs"
// Allows one plain command: git log|show|diff|grep|blame|status|ls-files|rev-parse, or git branch
// with listing flags only. No pipes, chains, redirects, substitutions or variables, and no path
// outside the work tree. rg is not allowed: its --pre and --hostname-bin options run another
// program; the agents search with the Grep tool.
// Exits 2 with the reason to block; exits 0 to defer to the normal permission flow.

const GIT = new Set(['log', 'show', 'diff', 'grep', 'blame', 'status', 'ls-files', 'rev-parse']);
const BRANCH_FLAGS = new Set(['--list', '-a', '--all', '-r', '--remotes', '-v', '-vv', '--show-current']);
// git options that write a file, run another program, or read a file outside the work tree
const GIT_DENY = [/^--output(=|$)/, /^-O/, /^--open-files-in-pager/, /^--ext-diff$/, /^--no-index$/, /^--contents(=|$)/];
// A path outside the work tree: absolute, in the home folder or in a parent folder, also as an
// option value (--x=/p, -f/p). git diff with such a path compares files outside the repository even
// without --no-index. Revisions such as HEAD~1 and main..HEAD do not match.
const OUTSIDE = /(^|=|^-[A-Za-z]+)[/~]|(^|[/=])\.\.(\/|$)/;
// Outside quotes these start chains, pipes, redirects, substitutions, expansion or escapes.
const UNQUOTED_DENY = /[;&|<>$`\\(){}!\n\r]/;
// Inside double quotes bash still expands or escapes these.
const DOUBLE_QUOTED_DENY = /[$`\\!]/;
const HELP = 'Only read-only git (log, show, diff, grep, blame, status, ls-files, rev-parse, branch --list) as one command, on paths inside the repository. Search files with the Grep tool. For a pattern with | or $, single-quote it.';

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
  if (cmd !== 'git') deny(`${cmd ?? '(empty)'} is not allowed.`);
  if (sub === 'branch') {
    if (rest.some((a) => !BRANCH_FLAGS.has(a))) deny('git branch is allowed only with listing flags.');
    return;
  }
  if (!GIT.has(sub)) deny(`git ${sub ?? ''} is not allowed.`);
  if (rest.some((a) => GIT_DENY.some((re) => re.test(a)))) deny('That git option writes a file, runs another program or reads a file outside the repository.');
  const outside = rest.find((a) => OUTSIDE.test(a));
  if (outside) deny(`${outside} is a path outside the repository; use a path relative to the repository.`);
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
