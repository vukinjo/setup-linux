// Shared read-only HTTP helpers for clickup-get.js, gitlab-get.js and github-get.js: requests, output,
// downloads, saved reads and references. Paging and the security checks stay in each script.
// Besides stdout, the scripts write only to <tmp>/agent-attachments/ and <tmp>/agent-output/, and, with
// --ticket, to the attachments folder of an existing ticket folder: ~/projects/ticket-flow-tickets/<ticket>/attachments/<service>/.
// Every request goes to one fixed API origin and is a GET, except one read-only GraphQL query that
// github-get.js sends as a POST to /graphql (the resolved state of review threads). The token is read from the environment here and
// never printed. The hooks allow only `bun --no-env-file --config=<empty bunfig> <script> <args>`,
// so these scripts are the only code that runs with the token.

import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { parseArgs as parseArgv } from 'node:util';

/** Exit codes of the scripts: bad arguments, token not set, error answer from the API. */
export const EXIT = { USAGE: 110, NO_TOKEN: 111, HTTP: 112 };

/** Items per page of a list endpoint (GitHub, GitLab). */
export const PER_PAGE = 100;
/** The most pages that one list read follows. */
export const MAX_PAGES = 20;
/** The most references of a full read whose title and state are read. */
export const MAX_REFS = 30;
/** The most files that one `attachments` command downloads. */
export const MAX_FILES = 50;

/**
 * Writes the message to stderr and stops the script.
 * @param {number} code The exit code, one of {@link EXIT}.
 * @param {string} message The text to write.
 * @returns {never}
 */
export function fail(code, message) {
  process.stderr.write(`${message}\n`);
  process.exit(code);
}

/**
 * Stops the script with the usage text and exit code {@link EXIT.USAGE}.
 * @param {string} text The usage text, without the `usage: ` prefix.
 * @returns {never}
 */
export function usage(text) {
  fail(EXIT.USAGE, `usage: ${text}`);
}

/**
 * Writes a note for the agent to stderr.
 * @param {string} text
 * @returns {void}
 */
export const note = (text) => process.stderr.write(`Note: ${text}\n`);

/**
 * Reads a token from the environment. Stops the script with {@link EXIT.NO_TOKEN} when it is not set.
 * @param {string} name The name of the environment variable, for example `GITHUB_TOKEN`.
 * @returns {string} The token. Never print it.
 */
export function token(name) {
  const value = process.env[name];
  if (!value) fail(EXIT.NO_TOKEN, `${name} is not set.`);
  return value;
}

/**
 * Checks a value against a pattern. Stops the script with {@link EXIT.USAGE} when it does not match.
 * @param {unknown} value The value to check. It must be a string.
 * @param {RegExp} pattern The pattern that the whole value must match.
 * @param {string} what The name of the value for the error message.
 * @returns {string} The value.
 */
export function check(value, pattern, what) {
  if (typeof value !== 'string' || !pattern.test(value)) fail(EXIT.USAGE, `Invalid ${what}: ${value ?? '(missing)'}`);
  return value;
}

/**
 * @typedef {object} Options
 * @property {boolean} [all] `--all`: read every page.
 * @property {string[]} [fields] `--fields a,b.c`: the dotted fields to keep.
 * @property {number} [limit] `--limit N`: keep the first N items of a list.
 * @property {number} [tail] `--tail N`: keep the last N lines of a text.
 * @property {number} [part] `--part N`: print part N of a long output.
 * @property {string} [accept] `--accept`: any other option, kept as text.
 */

/**
 * Splits argv into positionals and the options named in `allowed`, with `parseArgs` of node:util in
 * strict mode: --all is a flag; --fields, --limit, --tail and --part are checked; any other option
 * (--accept) is kept as text. Stops the script with {@link EXIT.USAGE} for an option that is not
 * allowed, has no value or has a value that fails its check.
 * @param {string[]} argv The arguments after the script path.
 * @param {string[]} allowed The option names without `--`.
 * @returns {{ positional: string[], options: Options }}
 */
export function parseArgs(argv, allowed) {
  let parsed;
  try {
    const config = Object.fromEntries(allowed.map((a) => [a, { type: a === 'all' ? 'boolean' : 'string' }]));
    parsed = parseArgv({ args: argv, options: config, strict: true, allowPositionals: true });
  } catch (error) {
    // Only the first sentence: the rest tells how to pass a positional after `--`, which no command needs.
    fail(EXIT.USAGE, `${error.message.split(/\.\s/)[0]}. Allowed: ${allowed.map((a) => `--${a}`).join(' ')}`);
  }
  const options = { ...parsed.values };
  if (options.fields !== undefined) options.fields = check(options.fields, /^[A-Za-z0-9_.,]+$/, '--fields').split(',');
  for (const name of ['limit', 'tail', 'part']) {
    if (options[name] !== undefined) options[name] = Number(check(options[name], /^[1-9][0-9]{0,5}$/, `--${name}`));
  }
  return { positional: parsed.positionals, options };
}

/**
 * Builds the request URL for a caller-given path and refuses anything outside the API base.
 * Git Bash rewrites an argument that starts with `/` into a Windows path, and the URL parser
 * resolves `..`, `%2e%2e` and `\`, so the check runs on the parsed URL.
 * @param {string} base The API base URL, with a trailing `/`.
 * @param {string} path The path relative to the base, with an optional query.
 * @param {Record<string, string | number>} [query] Query parameters; they replace the same names in the path.
 * @returns {URL}
 */
export function apiUrl(base, path, query = {}) {
  check(path, /^[A-Za-z0-9/_.~%=&?,:+@-]+$/, 'path');
  const baseUrl = new URL(base);
  const url = new URL(path, baseUrl);
  if (url.origin !== baseUrl.origin || !url.pathname.startsWith(baseUrl.pathname)) {
    fail(EXIT.USAGE, `Path ${path} is outside ${base}.`);
  }
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  return url;
}

/**
 * The base URL of a service from an environment variable: a plain https URL, with an optional path
 * prefix and no credentials, query or hash. Stops the script with {@link EXIT.USAGE} when it is not.
 * @param {string} name The environment variable, for example `GITLAB_URL`.
 * @param {string} fallback The URL when the variable is not set or empty.
 * @returns {string} The origin and path, without a trailing `/`.
 */
export function baseUrl(name, fallback) {
  const value = process.env[name] || fallback;
  let url;
  try {
    url = new URL(value);
  } catch {
    fail(EXIT.USAGE, `${name} is not a URL: ${value}`);
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    fail(EXIT.USAGE, `${name} must be a plain https URL: ${value}`);
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

/**
 * The path segments of a caller-given path below the API base, each %-decoded and in lower case, as
 * the API decodes them, for the secret-path checks. Stops the script with {@link EXIT.USAGE} when the
 * path is outside the base or has an invalid %-escape.
 * @param {string} base The API base URL, with a trailing `/`.
 * @param {string} path The path relative to the base.
 * @returns {string[]} For example `['repos', 'o', 'r', 'actions', 'variables']`.
 */
export function pathSegments(base, path) {
  return apiUrl(base, path)
    .pathname.slice(new URL(base).pathname.length)
    .split('/')
    .map((s) => {
      try {
        return decodeURIComponent(s).toLowerCase();
      } catch {
        return fail(EXIT.USAGE, `Path ${path} has an invalid %-escape.`);
      }
    });
}

// GitHub's secondary rate limits refuse many requests at once, so at most this many run together.
const MAX_PARALLEL = 5;
// A request that hangs would block the agent until its turn limit; a download of 50 MB still fits.
const TIMEOUT_MS = 60000;
let active = 0;
const waiting = [];

/**
 * A fetch that waits for a free slot (at most {@link MAX_PARALLEL} run together) and stops after
 * {@link TIMEOUT_MS}, also while the body is read. A timeout rejects with a `TimeoutError`.
 * @param {URL | string} url
 * @param {RequestInit} init
 * @returns {Promise<Response>}
 */
export async function request(url, init) {
  if (active < MAX_PARALLEL) active++;
  // A finished request gives its slot directly to the next waiting one; `active` stays the same.
  else await new Promise((resolve) => waiting.push(resolve));
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } finally {
    const next = waiting.shift();
    if (next) next();
    else active--;
  }
}

/**
 * The path and query of a URL, without the origin, for error messages.
 * @param {URL} url
 * @returns {string}
 */
const shortPath = (url) => `${url.pathname}${url.search}`;

/**
 * GET with the auth headers. A redirect is followed with the headers only within the same origin.
 * With `bareRedirect`, a redirect to another origin (a signed log URL) is followed once without them.
 * Stops the script with {@link EXIT.HTTP} for an error answer, unless `soft` is set.
 * @param {URL | string} url The request URL.
 * @param {Record<string, string>} headers The request headers, with the token.
 * @param {object} [settings]
 * @param {boolean} [settings.bareRedirect] Follow one https redirect to another origin, without the headers.
 * @param {boolean} [settings.soft] Return null for an error answer, so that the caller can try another route.
 * @returns {Promise<Response | null>} The response; null only when `soft` is set and the request failed.
 */
export async function get(url, headers, { bareRedirect = false, soft = false } = {}) {
  let current = new URL(url);
  for (let hop = 0; hop < 5; hop++) {
    const response = await request(current, { method: 'GET', headers, redirect: 'manual' });
    if (response.status < 300 || response.status >= 400) {
      if (!response.ok) {
        // `soft` lets a caller try another route: it gets null instead of the exit.
        if (soft) return null;
        fail(EXIT.HTTP, `${response.status} GET ${shortPath(current)}: ${(await response.text()).slice(0, 500)}`);
      }
      return response;
    }
    const location = response.headers.get('location');
    if (!location) fail(EXIT.HTTP, `${response.status} GET ${shortPath(current)} without a Location header.`);
    const next = new URL(location, current);
    if (next.origin === current.origin) {
      current = next;
      continue;
    }
    if (!bareRedirect || next.protocol !== 'https:') {
      fail(EXIT.HTTP, `${response.status} GET ${shortPath(current)} redirects to ${next.origin}; not followed.`);
    }
    const bare = await request(next, { method: 'GET', redirect: 'manual' });
    if (!bare.ok) {
      if (soft) return null;
      fail(EXIT.HTTP, `${bare.status} GET (redirected to ${next.origin})`);
    }
    return bare;
  }
  fail(EXIT.HTTP, `Too many redirects for ${shortPath(url)}.`);
}

/**
 * GET a URL and parse the JSON answer.
 * @param {URL | string} url The request URL.
 * @param {Record<string, string>} headers The request headers, with the token.
 * @returns {Promise<any>}
 */
export async function getJson(url, headers) {
  return json(await get(url, headers));
}

/**
 * A GET whose error answer does not stop the read: null instead of the exit.
 * @param {URL | string} url The request URL.
 * @param {Record<string, string>} headers The request headers, with the token.
 * @returns {Promise<any | null>}
 */
export async function softJson(url, headers) {
  const response = await get(url, headers, { soft: true });
  return response ? json(response) : null;
}

/**
 * Parses the body of a response as JSON. Stops the script with {@link EXIT.HTTP} when it is not JSON.
 * @param {Response} response
 * @returns {Promise<any>}
 */
export async function json(response) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    return fail(EXIT.HTTP, `GET ${shortPath(new URL(response.url))} did not answer with JSON: ${text.slice(0, 200)}`);
  }
}

/**
 * Reads a JSON or text response; JSON is parsed, anything else is returned as text.
 * @param {Response} response
 * @returns {Promise<any>} The parsed JSON, or the text.
 */
export async function body(response) {
  const type = response.headers.get('content-type') ?? '';
  return type.includes('json') ? json(response) : response.text();
}

/**
 * A list endpoint answers with an array, or with an object that wraps one array next to its
 * `total_count` (GitHub's `items`, `check_runs`, `workflow_runs`, `statuses`). Returns that array,
 * or null when there is none.
 * @param {unknown} data A parsed JSON answer.
 * @returns {any[] | null}
 */
export function listOf(data) {
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object' && 'total_count' in data) {
    const arrays = Object.values(data).filter(Array.isArray);
    if (arrays.length === 1) return arrays[0];
  }
  return null;
}

/**
 * Runs a script's main function; a network failure exits 112 like an HTTP error.
 * @param {() => Promise<void>} main
 * @returns {Promise<void>}
 */
export async function run(main) {
  try {
    await main();
  } catch (error) {
    fail(EXIT.HTTP, `Request failed: ${error?.message ?? error}`);
  }
}

/**
 * Reads a dotted field of a value. A missing step gives `undefined` or `null`.
 * @param {any} value
 * @param {string} path For example `user.login`.
 * @returns {any}
 */
function pick(value, path) {
  return path.split('.').reduce((v, key) => (v == null ? v : v[key]), value);
}

/**
 * Keeps only the given dotted fields of an object, or of each object in an array.
 * @param {any} data An object or an array of objects.
 * @param {string[]} [fields] The dotted fields. Without them, the data is returned unchanged.
 * @returns {any}
 */
export function project(data, fields) {
  if (!fields) return data;
  const one = (item) => Object.fromEntries(fields.map((f) => [f, pick(item, f)]));
  return Array.isArray(data) ? data.map(one) : one(data);
}

// The agents see only a short preview of a long Bash output and cannot open the rest, so output
// longer than this is printed in parts, one part per call, chosen with --part N.
const PART_CHARS = 25000;

/**
 * Cuts a text into parts of at most {@link PART_CHARS} characters, at line ends where possible, and
 * prints one part with a footer that names the next part. Stops the script with {@link EXIT.USAGE}
 * when the part does not exist.
 * @param {string} text
 * @param {number} [part] The part to print, from 1.
 * @returns {void}
 */
function writeParts(text, part = 1) {
  const parts = [];
  let current = '';
  for (const line of text.split('\n')) {
    // A single line longer than a part is cut into pieces.
    for (let piece = line; ; piece = piece.slice(PART_CHARS)) {
      const chunk = piece.slice(0, PART_CHARS);
      if (current && current.length + chunk.length + 1 > PART_CHARS) {
        parts.push(current);
        current = '';
      }
      current += current ? `\n${chunk}` : chunk;
      if (piece.length <= PART_CHARS) break;
    }
  }
  parts.push(current);
  if (part > parts.length) fail(EXIT.USAGE, `--part ${part}: the output has ${parts.length} part(s).`);
  const footer = parts.length > 1 ? `\n[part ${part} of ${parts.length}${part < parts.length ? `; run the same command with --part ${part + 1} for the next part` : ''}]` : '';
  process.stdout.write(`${parts[part - 1]}${footer}\n`);
}

/**
 * Applies --fields, --limit and --tail, then prints JSON or text, in parts when it is long.
 * @param {any} data A text, or a value to print as JSON.
 * @param {Options} [options] The parsed options; `fields` and `limit` apply to JSON, `tail` to text.
 * @returns {void}
 */
export function print(data, { fields, limit, tail, part } = {}) {
  if (typeof data === 'string') {
    // A log ends with a newline; without trimming it, --tail N would keep N-1 lines and a blank.
    const lines = data.replace(/\n$/, '').split('\n');
    writeParts((tail ? lines.slice(-tail) : lines).join('\n'), part);
    return;
  }
  let out = data;
  // --fields or --limit on a wrapped list applies to the list, unless a field names a top-level key.
  const wrapped = !Array.isArray(out) && listOf(out);
  if (wrapped && (limit || fields) && !fields?.some((f) => f.split('.')[0] in out)) out = wrapped;
  if (limit && Array.isArray(out)) out = out.slice(0, limit);
  writeParts(JSON.stringify(project(out, fields), null, 2), part);
}

/**
 * ISO 8601 UTC without milliseconds, from a Date, an ISO string or Unix milliseconds.
 * @param {Date | string | number} value Unix milliseconds can also come as a string of digits.
 * @returns {string} For example `2026-12-12T09:30:00Z`.
 */
export const isoSeconds = (value) => new Date(typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value).toISOString().replace(/\.\d{3}Z$/, 'Z');

/**
 * The current time as ISO 8601 UTC without milliseconds.
 * @returns {string}
 */
export const now = () => isoSeconds(new Date());

// Attachments. A download goes to one fixed folder, <tmp>/agent-attachments/<service>/, under a name
// the script builds (a hash of the source plus the sanitized file name), never one the caller
// chooses. The agent prints the local path; the caller reads the file. The file is data, not code.
const MAX_BYTES = 50 * 1024 * 1024;

/**
 * Parses a URL the caller or a fetched page named: https only, no credentials, host passes `hostOk`.
 * Stops the script with {@link EXIT.USAGE} when one of these checks fails.
 * @param {string} value The URL.
 * @param {(hostname: string) => boolean} hostOk Tells if the host is an allowed attachment host.
 * @param {string} what The name of the value for the error message.
 * @returns {URL}
 */
export function httpsUrl(value, hostOk, what) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return fail(EXIT.USAGE, `Invalid ${what}: ${value ?? '(missing)'}`);
  }
  if (url.protocol !== 'https:' || url.username || url.password || !hostOk(url.hostname)) {
    fail(EXIT.USAGE, `${what} ${url.origin} is not an allowed attachment host.`);
  }
  return url;
}

/**
 * The last path segment of a URL as a file name, %-decoded when possible.
 * @param {URL | string} url
 * @returns {string} The name, or `file` when the path is empty.
 */
export function nameFromUrl(url) {
  const last = new URL(url).pathname.split('/').filter(Boolean).pop() ?? 'file';
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/**
 * @typedef {object} Download
 * @property {string} path The local path of the saved file.
 * @property {number} bytes The size of the file.
 * @property {string} content_type The content type of the answer, or `unknown`.
 * @property {string} source The source of the file, as the caller gave it.
 */

/**
 * @typedef {object} AttachmentFolder
 * @property {string} dir The folder that the files are saved to.
 * @property {string} [final] With a ticket: the folder that `dir` replaces when every file is saved.
 */

/**
 * The folder for the files of an `attachments` command. Without a ticket: <tmp>/agent-attachments/<service>/,
 * shared by all reads. With a ticket: ~/projects/ticket-flow-tickets/<ticket>/attachments/<service>/, which holds only the
 * files of the last download (see {@link downloadAll}). Stops the script with {@link EXIT.USAGE} when the
 * ticket id is not valid or the ticket folder has no plan file.
 * @param {string} service The folder of the service: `clickup`, `gitlab` or `github`.
 * @param {string} [ticket] The `--ticket` value: a ClickUp task id.
 * @returns {AttachmentFolder}
 */
export function attachmentFolder(service, ticket) {
  if (ticket === undefined) return { dir: join(tmpdir(), 'agent-attachments', service) };
  const ticketDir = join(homedir(), 'projects', 'ticket-flow-tickets', check(ticket, /^[A-Za-z0-9]{1,32}$/, '--ticket'));
  if (!existsSync(join(ticketDir, 'plan.html'))) fail(EXIT.USAGE, `${ticketDir} has no plan file; --ticket needs a ticket folder that /tf-analyze made.`);
  const final = join(ticketDir, 'attachments', service);
  return { dir: `${final}.new`, final };
}

/**
 * Saves a response body to a folder (see {@link attachmentFolder}). Stops the script with
 * {@link EXIT.HTTP} when the body is larger than {@link MAX_BYTES}.
 * @param {string} dir The folder.
 * @param {Response} response The answer with the file.
 * @param {string} name The file name; the script sanitizes it.
 * @param {URL | string} source The source; its hash makes the saved name unique.
 * @returns {Promise<Download>}
 */
export async function saveDownload(dir, response, name, source) {
  const length = Number(response.headers.get('content-length') ?? 0);
  if (length > MAX_BYTES) fail(EXIT.HTTP, `${name} is ${length} bytes; the limit is ${MAX_BYTES}.`);
  const data = Buffer.from(await response.arrayBuffer());
  if (data.length > MAX_BYTES) fail(EXIT.HTTP, `${name} is larger than ${MAX_BYTES} bytes.`);
  const safe = safeName(name).slice(-100) || 'file';
  const path = savePrivate(dir, `${createHash('sha256').update(String(source)).digest('hex').slice(0, 8)}-${safe}`, data);
  return { path, bytes: data.length, content_type: response.headers.get('content-type') ?? 'unknown', source: String(source) };
}

/**
 * Downloads the files of an `attachments` command, one at a time: each file stays in memory (up to
 * 50 MB) until it is saved. With a ticket, the files go to a new folder that replaces the attachments
 * folder of the service only when every file is saved: the folder then holds exactly the current files,
 * and a failed download leaves the files of the last download in place. Stops the script with
 * {@link EXIT.USAGE} when there are more than {@link MAX_FILES}.
 * @template T
 * @template {{ path: string }} R
 * @param {T[]} list The files to download.
 * @param {AttachmentFolder} folder From {@link attachmentFolder}.
 * @param {(item: T, dir: string) => Promise<R>} fetchOne Downloads one file and saves it to `dir` with {@link saveDownload}.
 * @param {string} [hint] A text added to the error message, for example another command to use.
 * @returns {Promise<R[]>} The files, with their paths in the final folder.
 */
export async function downloadAll(list, folder, fetchOne, hint = '') {
  if (list.length > MAX_FILES) fail(EXIT.USAGE, `${list.length} attachments; the limit is ${MAX_FILES}.${hint}`);
  if (folder.final) {
    // A new folder: a failed earlier run can have left one behind.
    rmSync(folder.dir, { recursive: true, force: true });
    mkdirSync(folder.dir, { recursive: true, mode: 0o700 });
  }
  const out = [];
  for (const item of list) out.push(await fetchOne(item, folder.dir));
  if (!folder.final) return out;
  rmSync(folder.final, { recursive: true, force: true });
  renameSync(folder.dir, folder.final);
  return out.map((o) => ({ ...o, path: join(folder.final, basename(o.path)) }));
}

/**
 * A name that is safe as a file name: only letters, digits, `.`, `_` and `-`, and no leading dot.
 * @param {unknown} name
 * @returns {string}
 */
export const safeName = (name) => String(name).replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '');

/**
 * Saves a text the script rendered (a full ticket read) to <tmp>/agent-output/<service>/<name>, for
 * the caller to read, and returns the path. `name` is built by the script from checked values.
 * @param {string} service The folder of the service: `clickup`, `gitlab` or `github`.
 * @param {string} name The file name.
 * @param {string} text
 * @returns {string} The local path.
 */
export function saveText(service, name, text) {
  return savePrivate(join(tmpdir(), 'agent-output', service), name, text);
}

/**
 * Saves the full read to <tmp>/agent-output/<service>/<name> and returns the header with the path.
 * The agent gives the header and the path; the caller reads the file, so a long read is not retyped.
 * @param {string} service The folder of the service: `clickup`, `gitlab` or `github`.
 * @param {string} name The file name, made with {@link safeName}.
 * @param {string[]} header The header lines.
 * @param {string[]} sections The lines after the header.
 * @param {string} contents What the full read holds, for the path line.
 * @returns {string} The header and the path line.
 */
export function saveRead(service, name, header, sections, contents) {
  const full = [...header, ...sections].join('\n');
  const path = saveText(service, name, `${full}\n`);
  return [...header, `- Full read (${contents}): ${path} (${full.length} characters)`].join('\n');
}

/**
 * Writes `data` to <dir>/<name>, readable only by this user.
 * @param {string} dir The folder, made when it does not exist.
 * @param {string} name The file name.
 * @param {string | Buffer} data
 * @returns {string} The local path.
 */
function savePrivate(dir, name, data) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const path = join(dir, name);
  writeFileSync(path, data, { mode: 0o600 });
  chmodSync(path, 0o600);
  return path;
}

/**
 * Markdown link and image targets in a text: [name](target) and ![alt](target), with the name.
 * @param {unknown} [text]
 * @returns {{ name: string, target: string }[]}
 */
export function markdownLinks(text = '') {
  const found = [];
  for (const m of String(text).matchAll(/!?\[([^\]]*)\]\(\s*<?([^)\s>]+)>?[^)]*\)/g)) found.push({ name: m[1], target: m[2] });
  return found;
}

// References in a full read. Code in a text is replaced first, so a reference in code is not found.
export const CODE = /```[\s\S]*?```|`[^`\n]*`/g;
// A ClickUp task link: /t/<id> or /t/<workspace id>/<id>. A link to a custom id (ABC-123) is not matched.
export const CLICKUP_LINK = /https?:\/\/app\.clickup\.com\/t\/(?:[0-9]+\/)?([A-Za-z0-9]+)(?![\w-]|\/\w)/g;

/**
 * Adds a reference to a map, once per key, with the place it is in.
 * @param {Map<string, object & { where: Set<string> }>} map
 * @param {string} key
 * @param {object} value The fields of the reference.
 * @param {string} where Its place, for example `description` or `comment 123`.
 * @returns {void}
 */
export function addRef(map, key, value, where) {
  if (!map.has(key)) map.set(key, { ...value, where: new Set() });
  map.get(key).where.add(where);
}

/**
 * The places of a reference as text.
 * @param {Set<string>} where
 * @returns {string} For example `in description, comment 123`.
 */
export const places = (where) => `in ${[...where].join(', ')}`;

/**
 * The text of a reference that the token cannot read.
 * @param {string} label The reference, for example `owner/repo#12`.
 * @param {string} command The command that shows the error, for example `get repos/o/r/issues/12`.
 * @returns {string}
 */
export const unreadable = (label, command) => `${label}: (could not be read; run \`${command}\` for the error)`;

/**
 * One line per reference with its places, read in parallel, at most {@link MAX_REFS}. A reference
 * after the cap gets a line that says it was not read.
 * @template {{ where: Set<string> }} R
 * @param {R[]} refs
 * @param {(r: R) => string} label The reference as text, for example `owner/repo#12`.
 * @param {(r: R, label: string) => Promise<string>} read Reads the reference with a soft read and
 *   gives `<label>: <title and state>`, or {@link unreadable} when the read failed.
 * @returns {Promise<string[]>}
 */
export function refLines(refs, label, read) {
  return Promise.all(
    refs.map(async (r, i) => `  - ${i < MAX_REFS ? await read(r, label(r)) : `${label(r)}: (not read; only the first ${MAX_REFS} references are read)`}, ${places(r.where)}`),
  );
}
