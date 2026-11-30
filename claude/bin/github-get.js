// Read-only GitHub client for the github agent, against https://api.github.com with $GITHUB_TOKEN:
//   get <path> [--all] [--fields a,b.c] [--limit N] [--tail N] [--accept diff|patch|raw]
//       any REST path (e.g. 'repos/o/r/pulls?state=open'); --all follows the Link header through
//       every page; 'repos/o/r/actions/jobs/<id>/logs' follows GitHub's redirect to the signed log
//       URL without the token; --accept diff gives a PR or commit as a raw diff
//   pr <owner/repo> <number>
//       the PR, its reviews, review comments, issue comments, check runs and commit statuses,
//       in the agent's output form
//   attachments <owner/repo> <number>
//       downloads the files linked in the PR description and comments (user-attachments, images) to a
//       local folder; prints the local path of each. Sent without the token: a file in a private
//       repo may need a browser sign-in and is reported as an error.
//   release-asset <owner/repo> <asset id>
//       downloads one release asset (id from `get repos/o/r/releases`) with the token
// REST only: GraphQL needs a POST. Exit 110: bad arguments, 111: GITHUB_TOKEN not set,
// 112: GitHub answered with an error.
import { apiUrl, body, check, fail, EXIT, get, httpsUrl, json, listOf, markdownLinks, nameFromUrl, now, parseArgs, print, run, saveDownload, token, usage } from './agent-http.js';

const BASE = 'https://api.github.com/';
const PER_PAGE = 100;
const USAGE = 'github-get.js get <path> [--all] [--fields a,b] [--limit N] [--tail N] [--accept diff|patch|raw] | pr <owner/repo> <number> | attachments <owner/repo> <number> | release-asset <owner/repo> <asset id>';
const ACCEPT = {
  json: 'application/vnd.github+json',
  diff: 'application/vnd.github.diff',
  patch: 'application/vnd.github.patch',
  raw: 'application/vnd.github.raw',
};

const headers = (accept = 'json') => {
  if (!ACCEPT[accept]) fail(EXIT.USAGE, `--accept takes ${Object.keys(ACCEPT).filter((a) => a !== 'json').join(', ')}.`);
  return {
    Authorization: `Bearer ${token('GITHUB_TOKEN')}`,
    Accept: ACCEPT[accept],
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'github-get.js',
  };
};
const repo = (r) => check(r, /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/, 'owner/repo');
const isJobLog = (url) => /^\/repos\/[^/]+\/[^/]+\/actions\/jobs\/[0-9]+\/logs$/.test(url.pathname);

function nextLink(response) {
  const match = /<([^>]+)>;\s*rel="next"/.exec(response.headers.get('link') ?? '');
  if (!match) return null;
  const next = new URL(match[1]);
  if (next.origin !== new URL(BASE).origin) fail(EXIT.HTTP, `Next page points to ${next.origin}; not followed.`);
  return next;
}

// Every page, joined. A wrapped list ({total_count, items: [...]}) is joined on its array.
async function all(path) {
  let url = apiUrl(BASE, path);
  if (!url.searchParams.has('per_page')) url.searchParams.set('per_page', PER_PAGE);
  let joined = null;
  while (url) {
    const response = await get(url, headers());
    const data = await json(response);
    const list = listOf(data);
    if (!list) {
      if (joined === null) return data;
      fail(EXIT.HTTP, `A later page of ${path} has no list; the pages read so far are not complete.`);
    }
    if (joined === null) joined = Array.isArray(data) ? [] : { ...data, [Object.keys(data).find((k) => data[k] === list)]: [] };
    (Array.isArray(joined) ? joined : listOf(joined)).push(...list);
    url = nextLink(response);
  }
  return joined;
}

async function one(path, accept = 'json') {
  const url = apiUrl(BASE, path);
  return body(await get(url, headers(accept), { bareRedirect: isJobLog(url) }));
}

// Files GitHub hosts for comments and descriptions.
const attachmentHost = (h) => h === 'github.com' || h.endsWith('.githubusercontent.com');
const attachmentPath = (u) => u.hostname !== 'github.com' || /^\/(user-attachments\/|[^/]+\/[^/]+\/assets\/)/.test(u.pathname);

function attachmentsIn(texts) {
  const found = new Map();
  for (const text of texts) {
    // Links and bare URLs (an HTML <img src> is not a Markdown link).
    const targets = [
      ...markdownLinks(text).map((l) => [l.name, l.target]),
      ...String(text ?? '').matchAll(/(?:src|href)="(https:[^"]+)"/g).map((m) => ['', m[1]]),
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

async function prTexts(r, number) {
  const p = await one(`repos/${r}/pulls/${number}`);
  const texts = [p.body];
  for (const path of [`pulls/${number}/reviews`, `pulls/${number}/comments`, `issues/${number}/comments`]) {
    texts.push(...(await all(`repos/${r}/${path}`)).map((x) => x.body));
  }
  return texts;
}

async function attachments(repoName, number) {
  const r = repo(repoName);
  check(number, /^[0-9]{1,10}$/, 'PR number');
  const list = attachmentsIn(await prTexts(r, number));
  if (list.length > 50) fail(EXIT.USAGE, `${list.length} attachments; the limit is 50.`);
  const out = [];
  for (const a of list) {
    const u = httpsUrl(a.url, attachmentHost, 'attachment URL');
    // No token goes to github.com or githubusercontent.com; a redirect to a signed URL is followed.
    out.push({ name: a.name, ...(await saveDownload('github', await get(u, { 'User-Agent': 'github-get.js' }, { bareRedirect: true }), a.name, u)) });
  }
  return out;
}

async function releaseAsset(repoName, id) {
  const r = repo(repoName);
  check(id, /^[0-9]{1,12}$/, 'asset id');
  const meta = await one(`repos/${r}/releases/assets/${id}`);
  const response = await get(apiUrl(BASE, `repos/${r}/releases/assets/${id}`), { ...headers(), Accept: 'application/octet-stream' }, { bareRedirect: true });
  return saveDownload('github', response, meta.name ?? `asset-${id}`, `${r}/releases/assets/${id}`);
}

const line = (c) => (c.line ?? c.original_line ?? '-');

async function pr(repoName, number) {
  const r = repo(repoName);
  check(number, /^[0-9]{1,10}$/, 'PR number');
  const p = await one(`repos/${r}/pulls/${number}`);
  const reviews = await all(`repos/${r}/pulls/${number}/reviews`);
  const reviewComments = await all(`repos/${r}/pulls/${number}/comments`);
  const issueComments = await all(`repos/${r}/issues/${number}/comments`);
  const checks = listOf(await all(`repos/${r}/commits/${p.head.sha}/check-runs`)) ?? [];
  const status = await all(`repos/${r}/commits/${p.head.sha}/status`);
  const files = attachmentsIn([p.body, ...reviews.map((x) => x.body), ...reviewComments.map((x) => x.body), ...issueComments.map((x) => x.body)]);
  const section = (title, items, render) => [`## ${title} (${items.length})`, '', items.map(render).join('\n\n') || 'none'].join('\n');
  return [
    `## PR #${p.number} in ${r}`,
    `- Title: ${p.title}`,
    `- URL: ${p.html_url}`,
    `- State: ${p.state}${p.merged_at ? ' (merged)' : ''} (draft: ${p.draft ? 'yes' : 'no'})`,
    `- Branches: ${p.head.ref} into ${p.base.ref}`,
    `- Author: ${p.user?.login}`,
    `- Created: ${p.created_at}`,
    `- Last updated: ${p.updated_at}`,
    `- Merged: ${p.merged_at ?? 'no'}`,
    `- Head SHA: ${p.head.sha}`,
    `- Combined status: ${status.state}`,
    `- Read at: ${now()}`,
    '',
    '### Description',
    '',
    p.body || 'none',
    '',
    `### Attachments (${files.length}; run \`attachments ${r} ${p.number}\` to download them)`,
    '',
    files.map((f) => `- ${f.name}: ${f.url}`).join('\n') || 'none',
    '',
    section('Reviews', reviews, (v) => [`### Review ${v.id}`, `- Author: ${v.user?.login}`, `- State: ${v.state}`, `- Submitted: ${v.submitted_at}`, '', v.body || '(no text)'].join('\n')),
    '',
    section('Review comments', reviewComments, (c) => [
      `### Review comment ${c.id}`,
      `- Author: ${c.user?.login}`,
      `- File: ${c.path}:${line(c)}`,
      `- In reply to: ${c.in_reply_to_id ?? 'none'}`,
      `- Review: ${c.pull_request_review_id ?? 'none'}`,
      `- Created: ${c.created_at}`,
      `- Last updated: ${c.updated_at}`,
      '',
      c.body,
    ].join('\n')),
    '',
    section('Comments', issueComments, (c) => [`### Comment ${c.id}`, `- Author: ${c.user?.login}`, `- Created: ${c.created_at}`, `- Last updated: ${c.updated_at}`, '', c.body].join('\n')),
    '',
    section('Check runs', checks, (c) => `- ${c.name}: ${c.status}${c.conclusion ? ` / ${c.conclusion}` : ''} (${c.html_url})`),
    '',
    section('Commit statuses', status.statuses ?? [], (s) => `- ${s.context}: ${s.state} (${s.target_url ?? 'no url'})`),
  ].join('\n');
}

const { positional, options } = parseArgs(process.argv.slice(2), ['all', 'fields', 'limit', 'tail', 'accept', 'part']);
const [command, ...rest] = positional;
await run(async () => {
  switch (command) {
    case 'get':
      if (rest.length !== 1) usage(USAGE);
      if (options.all && options.accept) usage('--all and --accept do not go together.');
      print(options.all ? await all(rest[0]) : await one(rest[0], options.accept ?? 'json'), options);
      break;
    case 'pr':
      if (rest.length !== 2) usage(USAGE);
      print(await pr(rest[0], rest[1]), options);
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
