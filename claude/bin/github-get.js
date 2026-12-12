// Read-only GitHub client for the github agent, against https://api.github.com with $GITHUB_TOKEN:
//   get <path> [--all] [--fields a,b.c] [--limit N] [--tail N] [--accept diff|patch|raw]
//       any REST path (e.g. 'repos/o/r/pulls?state=open'); --all follows the Link header through
//       every page (at most 20); 'repos/o/r/actions/jobs/<id>/logs' follows GitHub's redirect to the
//       signed log URL without the token; --accept diff gives a PR or commit as a raw diff. A path
//       with Actions variables is refused.
//   pr <owner/repo> <number>
//       the full PR read (header, description, attachments, reviews, review comments, comments,
//       check runs, commit statuses, timeline), saved to <tmp>/agent-output/github/; prints the
//       header, with the issues and PRs it refers to and their state, and that path
//   issue <owner/repo> <number>
//       the same for an issue
//   attachments <owner/repo> <number>
//       downloads the files linked in the PR or issue description and comments (user-attachments,
//       images) to a local folder; prints the local path of each. Sent without the token; images
//       come from GitHub's signed URLs, so they also download from a private repo.
//   release-asset <owner/repo> <asset id>
//       downloads one release asset (id from `get repos/o/r/releases`) with the token
// REST with GET only, plus one fixed GraphQL query (a POST) that `pr` sends to read the resolved state
// of the review threads; no other GraphQL is sent. Exit 110: bad arguments, 111: GITHUB_TOKEN not set,
// 112: GitHub answered with an error.
import { apiUrl, body, check, fail, EXIT, get, httpsUrl, json, listOf, markdownLinks, nameFromUrl, now, parseArgs, print, run, saveDownload, saveText, token, usage } from './agent-http.js';

const BASE = 'https://api.github.com/';
const PER_PAGE = 100;
const MAX_PAGES = 20;
const MAX_REFS = 30;
const MAX_FILES = 50;
const USAGE = 'github-get.js get <path> [--all] [--fields a,b] [--limit N] [--tail N] [--accept diff|patch|raw] | pr <owner/repo> <number> | issue <owner/repo> <number> | attachments <owner/repo> <number> | release-asset <owner/repo> <asset id>';
const ACCEPT = {
  json: 'application/vnd.github+json',
  // `full` adds body_html, where images have signed URLs that download without the token.
  full: 'application/vnd.github.full+json',
  diff: 'application/vnd.github.diff',
  patch: 'application/vnd.github.patch',
  raw: 'application/vnd.github.raw',
};

/**
 * The request headers with the token. Stops the script with {@link EXIT.USAGE} for an unknown `accept`.
 * @param {keyof ACCEPT} [accept] The media type key of {@link ACCEPT}.
 * @returns {Record<string, string>}
 */
const headers = (accept = 'json') => {
  if (!ACCEPT[accept]) fail(EXIT.USAGE, `--accept takes ${Object.keys(ACCEPT).filter((a) => a !== 'json' && a !== 'full').join(', ')}.`);
  return {
    Authorization: `Bearer ${token('GITHUB_TOKEN')}`,
    Accept: ACCEPT[accept],
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'github-get.js',
  };
};

/**
 * Checks an `owner/repo` argument.
 * @param {string} r
 * @returns {string}
 */
const repo = (r) => check(r, /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/, 'owner/repo');

/**
 * Checks a PR or issue number argument.
 * @param {string} n
 * @returns {string}
 */
const numberOf = (n) => check(n, /^[0-9]{1,10}$/, 'number');

/**
 * Tells if a URL is the log of an Actions job, which redirects to a signed URL on another origin.
 * @param {URL} url
 * @returns {boolean}
 */
const isJobLog = (url) => /^\/repos\/[^/]+\/[^/]+\/actions\/jobs\/[0-9]+\/logs$/.test(url.pathname);

/**
 * Writes a note for the agent to stderr.
 * @param {string} text
 * @returns {void}
 */
const note = (text) => process.stderr.write(`Note: ${text}\n`);

/**
 * Actions variables (repository, organization and environment) hold their values in clear text:
 * `.../actions/variables` and `.../environments/<name>/variables` are refused. Each segment is
 * decoded first, as GitHub decodes it; the owner and repo names after `repos/` are not checked.
 * Stops the script with {@link EXIT.USAGE} for a refused path.
 * @param {string} path The REST path that the caller gave.
 * @returns {string} The path.
 */
function allowedPath(path) {
  const segments = apiUrl(BASE, path)
    .pathname.split('/')
    .map((s) => {
      try {
        return decodeURIComponent(s).toLowerCase();
      } catch {
        return fail(EXIT.USAGE, `Path ${path} has an invalid %-escape.`);
      }
    });
  const from = segments[1] === 'repos' ? 4 : 2;
  const secret = segments.some((s, i) => i >= from && s === 'variables' && (segments[i - 1] === 'actions' || segments[i - 2] === 'environments'));
  if (secret) fail(EXIT.USAGE, `Path ${path} can answer with Actions variables; it is refused.`);
  return path;
}

/**
 * A page URL from the `Link` header of a response. Stops the script with {@link EXIT.HTTP} when the
 * URL is not on the API origin.
 * @param {Response} response
 * @param {string} rel The relation, for example `next` or `last`.
 * @returns {URL | null} The URL, or null when the header has no such relation.
 */
function link(response, rel) {
  const match = new RegExp(`<([^>]+)>;\\s*rel="${rel}"`).exec(response.headers.get('link') ?? '');
  if (!match) return null;
  const url = new URL(match[1]);
  if (url.origin !== new URL(BASE).origin) fail(EXIT.HTTP, `The ${rel} page points to ${url.origin}; not followed.`);
  return url;
}

/**
 * Every page, joined, at most `maxPages`. A wrapped list ({total_count, items: [...]}) is joined on
 * its array. When the cap stops the read, the result gets `more = true` and a note goes to stderr.
 * @param {string} path The REST path.
 * @param {keyof ACCEPT} [accept] The media type key of {@link ACCEPT}.
 * @param {number} [maxPages] The most pages to read.
 * @returns {Promise<any>} The joined array or wrapped list; the answer itself when it is not a list.
 */
async function all(path, accept = 'json', maxPages = MAX_PAGES) {
  let url = apiUrl(BASE, path);
  if (!url.searchParams.has('per_page')) url.searchParams.set('per_page', PER_PAGE);
  let joined = null;
  for (let page = 1; url; page++) {
    if (page > maxPages) {
      Object.defineProperty(joined, 'more', { value: true });
      note(`stopped after ${maxPages} pages of ${path}; there are more. Narrow the query.`);
      break;
    }
    const response = await get(url, headers(accept));
    const data = await json(response);
    const list = listOf(data);
    if (!list) {
      if (joined === null) return data;
      fail(EXIT.HTTP, `A later page of ${path} has no list; the pages read so far are not complete.`);
    }
    if (joined === null) joined = Array.isArray(data) ? [] : { ...data, [Object.keys(data).find((k) => data[k] === list)]: [] };
    (Array.isArray(joined) ? joined : listOf(joined)).push(...list);
    url = link(response, 'next');
  }
  return joined;
}

/**
 * One GET of a REST path. A job log follows its redirect to the signed URL.
 * @param {string} path The REST path.
 * @param {keyof ACCEPT} [accept] The media type key of {@link ACCEPT}.
 * @returns {Promise<any>} The parsed JSON, or the text.
 */
async function one(path, accept = 'json') {
  const url = apiUrl(BASE, path);
  return body(await get(url, headers(accept), { bareRedirect: isJobLog(url) }));
}

/**
 * The GraphQL query of {@link threadStates}. It only reads (no mutation).
 */
const THREADS_QUERY = `query($owner: String!, $name: String!, $number: Int!, $after: String) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      reviewThreads(first: 100, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes { isResolved resolvedBy { login } comments(first: 1) { nodes { databaseId } } }
      }
    }
  }
}`;

/**
 * The resolved state of the review threads of a PR. REST does not give it, so this reads it with one
 * GraphQL query. The query text is this constant and only reads (no mutation); the caller gives only
 * the owner, the repo and the number, which `pr` checks first. Returns a Map from the ID of the first
 * comment of each thread to { resolved, by }, or null when GitHub does not answer: the read goes on
 * without the state.
 * @param {string} r The checked `owner/repo`.
 * @param {string} number The checked PR number.
 * @returns {Promise<Map<number, { resolved: boolean, by?: string }> | null>}
 */
async function threadStates(r, number) {
  const [owner, name] = r.split('/');
  const states = new Map();
  let after = null;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const response = await fetch(new URL('graphql', BASE), {
      method: 'POST',
      headers: { ...headers(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: THREADS_QUERY, variables: { owner, name, number: Number(number), after } }),
      redirect: 'manual',
    });
    const data = response.ok ? await response.json().catch(() => null) : null;
    const threads = data?.data?.repository?.pullRequest?.reviewThreads;
    if (!threads) {
      const why = response.ok ? (data?.errors ?? []).map((e) => e.message).join('; ').slice(0, 300) || 'no review threads in the answer' : `${response.status}`;
      note(`POST /graphql (review thread states): ${why}; the resolved state of the review threads is not known.`);
      return null;
    }
    for (const t of threads.nodes ?? []) {
      const id = t.comments?.nodes?.[0]?.databaseId;
      if (id) states.set(id, { resolved: t.isResolved, by: t.resolvedBy?.login });
    }
    if (!threads.pageInfo?.hasNextPage) return states;
    after = threads.pageInfo.endCursor;
  }
  note(`stopped after ${MAX_PAGES} pages of review threads; the threads after them show "not known".`);
  return states;
}

/**
 * A GET whose failure does not stop the read: null instead of the exit.
 * @param {string} path The REST path.
 * @returns {Promise<any | null>}
 */
async function softJson(path) {
  const response = await get(apiUrl(BASE, path), headers(), { soft: true });
  return response ? json(response) : null;
}

/**
 * Tells if a host is one where GitHub hosts files for comments and descriptions.
 * camo.githubusercontent.com only proxies images from other hosts, so it is left out.
 * @param {string} h The host name.
 * @returns {boolean}
 */
const attachmentHost = (h) => h === 'github.com' || (h.endsWith('.githubusercontent.com') && h !== 'camo.githubusercontent.com');

/**
 * Tells if a URL on github.com is an uploaded file (`/user-attachments/` or `/<owner>/<repo>/assets/`).
 * A URL on another attachment host always passes.
 * @param {URL} u
 * @returns {boolean}
 */
const attachmentPath = (u) => u.hostname !== 'github.com' || /^\/(user-attachments\/|[^/]+\/[^/]+\/assets\/)/.test(u.pathname);

/**
 * The attachments that the texts link to, each once: Markdown links and images, and `src` or `href`
 * attributes of HTML.
 * @param {(string | null | undefined)[]} texts Markdown bodies or `body_html`.
 * @returns {{ name: string, url: string }[]}
 */
function attachmentsIn(texts) {
  const found = new Map();
  for (const text of texts) {
    // Links and bare URLs (an HTML <img src> is not a Markdown link).
    const targets = [
      ...markdownLinks(text).map((l) => [l.name, l.target]),
      ...String(text ?? '').matchAll(/(?:src|href)="(https:[^"]+)"/g).map((m) => ['', m[1].replaceAll('&amp;', '&')]),
    ];
    for (const [name, target] of targets) {
      try {
        const u = new URL(target);
        if (u.protocol === 'https:' && attachmentHost(u.hostname) && attachmentPath(u)) found.set(u.href, { name: name || nameFromUrl(u), url: u.href });
      } catch {}
    }
  }
  return [...found.values()];
}

/**
 * The description and comments of a PR or issue, with body_html (Accept `full`). A PR also gives its
 * reviews and review comments.
 * @param {string} r The checked `owner/repo`.
 * @param {string} number The checked number.
 * @returns {Promise<object[]>} The issue, then its comments, reviews and review comments.
 */
async function itemTexts(r, number) {
  const item = await one(`repos/${r}/issues/${number}`, 'full');
  const parts = [item, ...(await all(`repos/${r}/issues/${number}/comments`, 'full'))];
  if (item.pull_request) {
    parts.push(...(await all(`repos/${r}/pulls/${number}/reviews`, 'full')), ...(await all(`repos/${r}/pulls/${number}/comments`, 'full')));
  }
  return parts;
}

/**
 * The `attachments` command. Downloads from body_html: there, images have short-lived signed URLs
 * that need no token, also in a private repo. A text without body_html falls back to its Markdown.
 * Stops the script with {@link EXIT.USAGE} when there are more than {@link MAX_FILES} attachments.
 * @param {string} repoName The `owner/repo` argument.
 * @param {string} number The PR or issue number argument.
 * @returns {Promise<({ name: string } & import('./agent-http.js').Download)[]>}
 */
async function attachments(repoName, number) {
  const r = repo(repoName);
  numberOf(number);
  const list = attachmentsIn((await itemTexts(r, number)).map((x) => x.body_html ?? x.body));
  if (list.length > MAX_FILES) fail(EXIT.USAGE, `${list.length} attachments; the limit is ${MAX_FILES}.`);
  const out = [];
  for (const a of list) {
    const u = httpsUrl(a.url, attachmentHost, 'attachment URL');
    // No token goes to github.com or githubusercontent.com; a redirect to a signed URL is followed.
    out.push({ name: a.name, ...(await saveDownload('github', await get(u, { 'User-Agent': 'github-get.js' }, { bareRedirect: true }), a.name, `${u.origin}${u.pathname}`)) });
  }
  return out;
}

/**
 * The `release-asset` command: downloads one release asset with the token.
 * @param {string} repoName The `owner/repo` argument.
 * @param {string} id The asset id argument, from `get repos/o/r/releases`.
 * @returns {Promise<import('./agent-http.js').Download>}
 */
async function releaseAsset(repoName, id) {
  const r = repo(repoName);
  check(id, /^[0-9]{1,12}$/, 'asset id');
  const meta = await one(`repos/${r}/releases/assets/${id}`);
  const response = await get(apiUrl(BASE, `repos/${r}/releases/assets/${id}`), { ...headers(), Accept: 'application/octet-stream' }, { bareRedirect: true });
  return saveDownload('github', response, meta.name ?? `asset-${id}`, `${r}/releases/assets/${id}`);
}

// References in a text, outside code: issue and PR links on github.com, `#12` and `owner/repo#12`;
// and ClickUp task links. In the description, a reference after closes/fixes/resolves is marked.
const CODE = /```[\s\S]*?```|`[^`\n]*`/g;
const REF_URL = /https:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/(?:issues|pull)\/([0-9]{1,10})/g;
const REF_SHORT = /(?<![A-Za-z0-9_&/#.-])([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)?#([0-9]{1,10})(?![A-Za-z0-9_])/g;
const CLICKUP_LINK = /https?:\/\/app\.clickup\.com\/t\/(?:[0-9]+\/)?([A-Za-z0-9]+)(?![\w-]|\/\w)/g;   // not custom ids (ABC-123)
const CLOSING = /(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+$/i;

/**
 * @typedef {object} Source
 * @property {string | null | undefined} text A Markdown text.
 * @property {string} where Its place, for example `description` or `comment 123`.
 */

/**
 * The issues and PRs (and ClickUp tasks) that the sources refer to, each once with the places it is
 * in. A reference after closes/fixes/resolves in the description is marked `(closes)`.
 * @param {Source[]} sources
 * @param {string} current The `owner/repo` of the item, for `#12`.
 * @param {string} self The item's own reference (`owner/repo#12`), which is left out.
 * @returns {{ refs: { repo: string, num: string, where: Set<string> }[], clickup: { id: string, where: Set<string> }[] }}
 */
function references(sources, current, self) {
  const refs = new Map();
  const clickup = new Map();
  const add = (map, key, value, where) => {
    if (!map.has(key)) map.set(key, { ...value, where: new Set() });
    map.get(key).where.add(where);
  };
  for (const { text, where } of sources) {
    const plain = String(text ?? '').replace(CODE, ' ');
    for (const m of [...plain.matchAll(REF_URL), ...plain.matchAll(REF_SHORT)]) {
      const r = (m[1] ?? current).toLowerCase();
      const closes = where === 'description' && CLOSING.test(plain.slice(Math.max(0, m.index - 20), m.index));
      add(refs, `${r}#${m[2]}`, { repo: r, num: m[2] }, closes ? `${where} (closes)` : where);
    }
    for (const m of plain.matchAll(CLICKUP_LINK)) add(clickup, m[1], { id: m[1] }, where);
  }
  refs.delete(self.toLowerCase());
  return { refs: [...refs.values()], clickup: [...clickup.values()] };
}

/**
 * The places of a reference as text.
 * @param {Set<string>} where
 * @returns {string} For example `in description, comment 123`.
 */
const places = (where) => `in ${[...where].join(', ')}`;

/**
 * The state of an issue or PR (GitHub's issues endpoint answers for both), for "title (state)".
 * @param {object} x An issue from the issues endpoint.
 * @returns {string} For example `closed as not_planned` or `closed, PR, merged`.
 */
const issueState = (x) =>
  `${x.state}${x.state_reason && x.state_reason !== 'completed' ? ` as ${x.state_reason}` : ''}${x.pull_request ? `, PR${x.pull_request.merged_at ? ', merged' : ''}${x.draft ? ', draft' : ''}` : ''}`;

/**
 * One line per reference with the title and state, at most {@link MAX_REFS} read. A reference this
 * token cannot read does not stop the read; the line says so.
 * @param {{ repo: string, num: string, where: Set<string> }[]} refs
 * @returns {Promise<string[]>}
 */
async function refLines(refs) {
  const lines = [];
  for (const [i, r] of refs.entries()) {
    const label = `${r.repo}#${r.num}`;
    if (i >= MAX_REFS) {
      lines.push(`  - ${label}: (not read; only the first ${MAX_REFS} references are read), ${places(r.where)}`);
      continue;
    }
    const path = `repos/${r.repo}/issues/${r.num}`;
    const x = await softJson(path);
    lines.push(`  - ${label}: ${x ? `${x.title} (${issueState(x)})` : `(could not be read; run \`get ${path}\` for the error)`}, ${places(r.where)}`);
  }
  return lines;
}

/**
 * The `owner/repo` of the source issue of a cross-referenced event.
 * @param {object} s The source issue.
 * @returns {string}
 */
const sourceRepo = (s) => s.repository?.full_name ?? s.repository_url?.replace(/^.*\/repos\//, '') ?? 'unknown';

/**
 * The timeline as lines, without the comments and reviews (they have their own sections), and the
 * issues and PRs that refer to this one (cross-referenced events), with their state.
 * @param {object[]} events The events of the timeline endpoint, oldest first.
 * @returns {{ lines: string[], referencedBy: string[] }}
 */
function timeline(events) {
  const lines = [];
  const referencedBy = new Map();
  for (const e of events) {
    const who = e.actor?.login ?? e.user?.login ?? e.author?.name ?? 'unknown';
    const when = e.created_at ?? e.submitted_at ?? e.author?.date ?? 'unknown';
    switch (e.event) {
      case 'commented':
      case 'reviewed':
      case 'line-commented':
      case 'commit-commented':
        break;
      case 'committed':
        lines.push(`- ${when}: commit ${e.sha?.slice(0, 12)} by ${who}: ${(e.message ?? '').split('\n')[0]}`);
        break;
      case 'cross-referenced': {
        const s = e.source?.issue;
        if (!s) break;
        const label = `${sourceRepo(s)}#${s.number}`;
        referencedBy.set(label.toLowerCase(), `  - ${label}: ${s.title} (${issueState(s)}), on ${when}`);
        lines.push(`- ${when}: referenced in ${label} by ${who}`);
        break;
      }
      case 'labeled':
      case 'unlabeled':
        lines.push(`- ${when}: ${e.event} ${e.label?.name} by ${who}`);
        break;
      case 'review_requested':
      case 'review_request_removed':
        lines.push(`- ${when}: ${e.event} ${e.requested_reviewer?.login ?? e.requested_team?.name ?? 'unknown'} by ${who}`);
        break;
      case 'assigned':
      case 'unassigned':
        lines.push(`- ${when}: ${e.event} ${e.assignee?.login ?? 'unknown'} by ${who}`);
        break;
      case 'renamed':
        lines.push(`- ${when}: renamed from "${e.rename?.from}" to "${e.rename?.to}" by ${who}`);
        break;
      default:
        lines.push(`- ${when}: ${e.event} by ${who}${e.commit_id ? ` (${e.commit_id.slice(0, 12)})` : ''}`);
    }
  }
  return { lines, referencedBy: [...referencedBy.values()] };
}

/**
 * The reference lines of the header: referenced issues and PRs with their state, the issues and PRs
 * that refer to this one, and ClickUp tasks.
 * @param {Source[]} sources
 * @param {string} current The `owner/repo` of the item.
 * @param {string} self The item's own reference (`owner/repo#12`).
 * @param {string[]} referencedBy The lines from {@link timeline}.
 * @returns {Promise<string[]>}
 */
async function referenceHeader(sources, current, self, referencedBy) {
  const { refs, clickup } = references(sources, current, self);
  return [
    `- Referenced issues and PRs (in the description and comments): ${refs.length || 'none'}`,
    ...(await refLines(refs)),
    `- Referenced by (issues and PRs that mention this one): ${referencedBy.length || 'none'}`,
    ...referencedBy,
    `- Referenced ClickUp tasks (read them with the clickup agent): ${clickup.map((c) => `${c.id} ${places(c.where)}`).join('; ') || 'none'}`,
  ];
}

/**
 * Saves the full read to <tmp>/agent-output/github/<name> and returns the header with the path. The
 * agent gives the header and the path; the caller reads the file, so a long read is not retyped.
 * @param {string} name The file name, from {@link fileName}.
 * @param {string[]} header The header lines.
 * @param {string[]} sections The lines after the header.
 * @param {string} contents What the full read holds, for the path line.
 * @returns {string} The header and the path line.
 */
function saveRead(name, header, sections, contents) {
  const full = [...header, ...sections].join('\n');
  const path = saveText('github', name, `${full}\n`);
  return [...header, `- Full read (${contents}): ${path} (${full.length} characters)`].join('\n');
}

/**
 * The file name of a full read, from checked values.
 * @param {string} kind `pr` or `issue`.
 * @param {string} r The `owner/repo`.
 * @param {number | string} n The number.
 * @returns {string} For example `pr-owner_repo-12.md`.
 */
const fileName = (kind, r, n) => `${kind}-${r.replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '')}-${n}.md`;

/**
 * The logins of users, comma-separated.
 * @param {{ login: string }[] | null | undefined} users
 * @returns {string} The logins, or `none`.
 */
const logins = (users) => (users ?? []).map((u) => u.login).join(', ') || 'none';

/**
 * A Markdown section with a `##` title and one block per item.
 * @template T
 * @param {string} title
 * @param {T[]} items
 * @param {(item: T) => string} render Makes the block of one item.
 * @returns {string}
 */
const section = (title, items, render) => [`## ${title}`, '', items.map(render).join('\n\n') || 'none'].join('\n');

/**
 * A note for a list that the page cap stopped.
 * @param {any[] & { more?: boolean }} list A list from {@link all}.
 * @returns {string} The note, or an empty string.
 */
const partial = (list) => (list.more ? ' (only the first pages; there are more)' : '');

/**
 * A review comment's place: file, line or line range, side, and whether it is outdated.
 * @param {object} c A review comment.
 * @returns {string}
 */
function place(c) {
  const side = (s) => (s === 'LEFT' ? 'old' : 'new');
  if (c.line == null) return `${c.path}:${c.original_line ?? '-'} (outdated: the line changed after the comment; was on the ${side(c.original_side ?? c.side)} side)`;
  const range = c.start_line && c.start_line !== c.line ? `${c.start_line}-${c.line}` : c.line;
  return `${c.path}:${range} (${side(c.side)} side)`;
}

const FAILED = new Set(['failure', 'timed_out', 'cancelled', 'action_required', 'startup_failure']);

/**
 * The `pr` command: the full PR read (header, description, attachments, reviews, review comments,
 * comments, check runs, commit statuses, timeline), saved to a file.
 * @param {string} repoName The `owner/repo` argument.
 * @param {string} number The PR number argument.
 * @returns {Promise<string>} The header with the path of the full read.
 */
async function pr(repoName, number) {
  const r = repo(repoName);
  numberOf(number);
  const p = await one(`repos/${r}/pulls/${number}`, 'full');
  const reviews = await all(`repos/${r}/pulls/${number}/reviews`, 'full');
  const reviewComments = await all(`repos/${r}/pulls/${number}/comments`, 'full');
  const comments = await all(`repos/${r}/issues/${number}/comments`, 'full');
  const events = await all(`repos/${r}/issues/${number}/timeline`);
  const checks = listOf(await all(`repos/${r}/commits/${p.head.sha}/check-runs`)) ?? [];
  const status = await all(`repos/${r}/commits/${p.head.sha}/status`);
  const states = reviewComments.length ? await threadStates(r, number) : new Map();
  // A reply names the first comment of its thread in in_reply_to_id; that comment's ID is the thread ID.
  const threadOf = (c) => c.in_reply_to_id ?? c.id;
  const resolvedText = (c) => {
    const s = states?.get(threadOf(c));
    return s ? (s.resolved ? `yes${s.by ? ` (by ${s.by})` : ''}` : 'no') : 'not known';
  };
  const roots = reviewComments.filter((c) => !c.in_reply_to_id);
  const resolvedCount = roots.filter((c) => states?.get(c.id)?.resolved).length;
  const files = attachmentsIn([p, ...reviews, ...reviewComments, ...comments].map((x) => x.body));
  const { lines: history, referencedBy } = timeline(events);

  // The review state that counts for each reviewer: the last approval, change request or dismissal.
  const latest = new Map();
  for (const v of reviews) {
    const login = v.user?.login ?? 'unknown';
    if (['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(v.state)) latest.set(login, v.state.toLowerCase());
    else if (!latest.has(login) && v.state === 'COMMENTED') latest.set(login, 'commented');
  }
  // Each reply in a review thread also makes an empty COMMENTED review; those are left out.
  const shown = reviews.filter((v) => v.body || v.state !== 'COMMENTED');
  const counts = {};
  for (const c of checks) counts[c.conclusion ?? c.status] = (counts[c.conclusion ?? c.status] ?? 0) + 1;
  const failed = checks.filter((c) => FAILED.has(c.conclusion));
  const actionsJob = (c) => (c.app?.slug === 'github-actions' ? `, Actions job ${c.id}` : '');
  const sources = [
    { text: p.body, where: 'description' },
    ...reviews.map((v) => ({ text: v.body, where: `review ${v.id}` })),
    ...reviewComments.map((c) => ({ text: c.body, where: `review comment ${c.id}` })),
    ...comments.map((c) => ({ text: c.body, where: `comment ${c.id}` })),
  ];

  const header = [
    `## PR #${p.number} in ${r}`,
    `- Title: ${p.title}`,
    `- URL: ${p.html_url}`,
    `- State: ${p.state}${p.merged_at ? ' (merged)' : ''} (draft: ${p.draft ? 'yes' : 'no'})`,
    `- Branches: ${p.head.ref} into ${p.base.ref}`,
    `- Author: ${p.user?.login}`,
    `- Assignees: ${logins(p.assignees)}`,
    `- Requested reviewers: ${[...(p.requested_reviewers ?? []).map((u) => u.login), ...(p.requested_teams ?? []).map((t) => `team ${t.slug}`)].join(', ') || 'none'}`,
    `- Reviews (last state per reviewer): ${[...latest].map(([u, s]) => `${u} ${s}`).join(', ') || 'none'}`,
    `- Labels: ${(p.labels ?? []).map((l) => l.name).join(', ') || 'none'}`,
    `- Milestone: ${p.milestone?.title ?? 'none'}`,
    `- Created: ${p.created_at}`,
    `- Last updated: ${p.updated_at}`,
    `- Merged: ${p.merged_at ? `${p.merged_at} by ${p.merged_by?.login ?? 'unknown'}` : 'no'}`,
    `- Closed: ${p.closed_at ?? 'no'}`,
    `- Mergeable: ${p.mergeable ?? 'not computed yet'} (${p.mergeable_state ?? 'unknown'})`,
    `- Changes: ${p.changed_files} files, +${p.additions} -${p.deletions}, ${p.commits} commits`,
    `- Head SHA: ${p.head.sha}`,
    `- Checks: ${checks.length ? Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(', ') : 'none'}`,
    `- Failed checks: ${failed.map((c) => `${c.name} (check run ${c.id}${actionsJob(c)})`).join('; ') || 'none'}`,
    `- Commit statuses: ${status.total_count ? `${status.state} (${status.total_count})` : 'none'}`,
    ...(await referenceHeader(sources, r, `${r}#${p.number}`, referencedBy)),
    `- Reviews: ${shown.length}, review comments: ${reviewComments.length}${partial(reviewComments)}, comments: ${comments.length}${partial(comments)}`,
    `- Review threads: ${roots.length}, ${states ? `${resolvedCount} resolved` : 'resolved state not known'}`,
    `- Attachments: ${files.length}`,
    `- Read at: ${now()}`,
  ];
  const sections = [
    '',
    '### Description',
    '',
    p.body || 'none',
    '',
    `### Attachments (${files.length}; run \`attachments ${r} ${p.number}\` to download them)`,
    '',
    files.map((f) => `- ${f.name}: ${f.url}`).join('\n') || 'none',
    '',
    section(`Reviews (${shown.length}; ${reviews.length - shown.length} empty thread-reply reviews left out)`, shown, (v) =>
      [`### Review ${v.id}`, `- Author: ${v.user?.login}`, `- State: ${v.state}`, `- Submitted: ${v.submitted_at}`, '', v.body || '(no text)'].join('\n'),
    ),
    '',
    section(`Review comments (${reviewComments.length}; a thread is the first comment and the comments that reply to it)`, reviewComments, (c) =>
      [
        `### Review comment ${c.id}`,
        `- Author: ${c.user?.login}`,
        `- File: ${place(c)}`,
        `- In reply to: ${c.in_reply_to_id ?? 'none'}`,
        `- Thread: ${threadOf(c)}, resolved: ${resolvedText(c)}`,
        `- Review: ${c.pull_request_review_id ?? 'none'}`,
        `- Created: ${c.created_at}`,
        `- Last updated: ${c.updated_at}`,
        '',
        c.body,
      ].join('\n'),
    ),
    '',
    section(`Comments (${comments.length})`, comments, (c) => [`### Comment ${c.id}`, `- Author: ${c.user?.login}`, `- Created: ${c.created_at}`, `- Last updated: ${c.updated_at}`, '', c.body].join('\n')),
    '',
    `## Check runs (${checks.length})`,
    '',
    checks.map((c) => `- ${c.name}: ${c.status}${c.conclusion ? ` / ${c.conclusion}` : ''} (check run ${c.id}${actionsJob(c)}) ${c.html_url}`).join('\n') || 'none',
    '',
    `## Commit statuses (${status.statuses?.length ?? 0})`,
    '',
    (status.statuses ?? []).map((s) => `- ${s.context}: ${s.state} (${s.target_url ?? 'no url'})`).join('\n') || 'none',
    '',
    `## Timeline (${history.length}, oldest first; comments and reviews are above)`,
    '',
    history.join('\n') || 'none',
  ];
  return saveRead(fileName('pr', r, p.number), header, sections, 'description, attachments, reviews, comments, checks, timeline');
}

/**
 * The `issue` command: the full issue read (header, description, attachments, comments, timeline),
 * saved to a file. Stops the script with {@link EXIT.USAGE} when the number is a PR.
 * @param {string} repoName The `owner/repo` argument.
 * @param {string} number The issue number argument.
 * @returns {Promise<string>} The header with the path of the full read.
 */
async function issue(repoName, number) {
  const r = repo(repoName);
  numberOf(number);
  const i = await one(`repos/${r}/issues/${number}`, 'full');
  if (i.pull_request) fail(EXIT.USAGE, `#${number} in ${r} is a pull request; run pr ${r} ${number}.`);
  const comments = await all(`repos/${r}/issues/${number}/comments`, 'full');
  const events = await all(`repos/${r}/issues/${number}/timeline`);
  const files = attachmentsIn([i, ...comments].map((x) => x.body));
  const { lines: history, referencedBy } = timeline(events);
  const subs = i.sub_issues_summary;
  const sources = [{ text: i.body, where: 'description' }, ...comments.map((c) => ({ text: c.body, where: `comment ${c.id}` }))];
  const header = [
    `## Issue #${i.number} in ${r}`,
    `- Title: ${i.title}`,
    `- URL: ${i.html_url}`,
    `- Type: ${i.type?.name ?? 'none'}`,
    `- State: ${issueState(i)}${i.closed_at ? ` (closed ${i.closed_at} by ${i.closed_by?.login ?? 'unknown'})` : ''}`,
    `- Author: ${i.user?.login}`,
    `- Assignees: ${logins(i.assignees)}`,
    `- Labels: ${(i.labels ?? []).map((l) => l.name ?? l).join(', ') || 'none'}`,
    `- Milestone: ${i.milestone?.title ?? 'none'}`,
    `- Created: ${i.created_at}`,
    `- Last updated: ${i.updated_at}`,
    `- Sub-issues: ${subs?.total ? `${subs.completed} of ${subs.total} done` : 'none'}`,
    ...(await referenceHeader(sources, r, `${r}#${i.number}`, referencedBy)),
    `- Comments: ${comments.length}${partial(comments)}`,
    `- Attachments: ${files.length}`,
    `- Read at: ${now()}`,
  ];
  const sections = [
    '',
    '### Description',
    '',
    i.body || 'none',
    '',
    `### Attachments (${files.length}; run \`attachments ${r} ${i.number}\` to download them)`,
    '',
    files.map((f) => `- ${f.name}: ${f.url}`).join('\n') || 'none',
    '',
    section(`Comments (${comments.length})`, comments, (c) => [`### Comment ${c.id}`, `- Author: ${c.user?.login}`, `- Created: ${c.created_at}`, `- Last updated: ${c.updated_at}`, '', c.body].join('\n')),
    '',
    `## Timeline (${history.length}, oldest first; comments are above)`,
    '',
    history.join('\n') || 'none',
  ];
  return saveRead(fileName('issue', r, i.number), header, sections, 'description, attachments, comments, timeline');
}

const { positional, options } = parseArgs(process.argv.slice(2), ['all', 'fields', 'limit', 'tail', 'accept', 'part']);
const [command, ...rest] = positional;
await run(async () => {
  switch (command) {
    case 'get': {
      if (rest.length !== 1) usage(USAGE);
      if (options.all && options.accept) usage('--all and --accept do not go together.');
      const path = allowedPath(rest[0]);
      if (options.all) {
        print(await all(path), options);
        break;
      }
      const url = apiUrl(BASE, path);
      const response = await get(url, headers(options.accept ?? 'json'), { bareRedirect: isJobLog(url) });
      const next = link(response, 'next');
      const last = link(response, 'last')?.searchParams.get('page');
      print(await body(response), options);
      if (next) note(`this is one page; more exist${last ? ` (${last} pages)` : ''}. Run with --all for every page, or add page=${next.searchParams.get('page')} to the path.`);
      break;
    }
    case 'pr':
      if (rest.length !== 2) usage(USAGE);
      print(await pr(rest[0], rest[1]), options);
      break;
    case 'issue':
      if (rest.length !== 2) usage(USAGE);
      print(await issue(rest[0], rest[1]), options);
      break;
    case 'attachments':
      if (rest.length !== 2) usage(USAGE);
      print(await attachments(rest[0], rest[1]), options);
      break;
    case 'release-asset':
      if (rest.length !== 2) usage(USAGE);
      print(await releaseAsset(rest[0], rest[1]), options);
      break;
    default:
      usage(USAGE);
  }
});
