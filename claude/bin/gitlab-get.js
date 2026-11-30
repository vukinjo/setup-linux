// Read-only GitLab client for the gitlab agent, against <GITLAB_URL>/api/v4 with $GITLAB_TOKEN.
// GITLAB_URL is the https address of the GitLab instance (default https://gitlab.com):
//   get <path> [--all] [--fields a,b.c] [--limit N] [--tail N]
//       any API path below /api/v4 (e.g. 'projects/group%2Fsubgroup%2Fproject/merge_requests?state=opened');
//       --all reads every page, --tail N keeps the last N lines of a text answer such as a job trace
//   ticket-work <project> <ticket> [<ticket>...]
//       the branches whose name holds each ticket id, and their MRs; falls back to an MR search in all projects
//   mr <project> <iid>
//       the MR, its description and every discussion note, system notes apart, in the agent's output form
//   attachments <project> <iid>
//       downloads the files linked in the MR description and notes (/uploads/...) to a local
//       folder; prints the local path of each
// <project> is a path (group/subgroup/project) or a numeric id.
// Exit 110: bad arguments, 111: GITLAB_TOKEN not set, 112: GitLab answered with an error.
import { apiUrl, body, check, EXIT, fail, get, getJson, json, markdownLinks, now, parseArgs, print, run, saveDownload, token, usage } from './agent-http.js';

// The GitLab instance: $GITLAB_URL, a plain https URL (a path prefix is allowed), default https://gitlab.com.
const ORIGIN = gitlabUrl(process.env.GITLAB_URL || 'https://gitlab.com');
const BASE = `${ORIGIN}/api/v4/`;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
// Uploads linked in a text: /uploads/<32 hex>/<name>, relative or under this GitLab instance.
const UPLOADS = new RegExp(`^(?:${escapeRe(ORIGIN)}(?:/[A-Za-z0-9_./-]+?)?)?/uploads/([0-9a-f]{32})/([^/?#]+)$`);

function gitlabUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    fail(EXIT.USAGE, `GITLAB_URL is not a URL: ${value}`);
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    fail(EXIT.USAGE, `GITLAB_URL must be a plain https URL: ${value}`);
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}
const PER_PAGE = 100;
const USAGE = 'gitlab-get.js get <path> [--all] [--fields a,b] [--limit N] [--tail N] | ticket-work <project> <ticket>... | mr <project> <iid> | attachments <project> <iid>';

const headers = () => ({ 'PRIVATE-TOKEN': token('GITLAB_TOKEN') });
const project = (p) => encodeURIComponent(check(p, /^([0-9]+|[A-Za-z0-9_.-]+(\/[A-Za-z0-9_.-]+)+)$/, 'project'));
const ticketId = (t) => check(t, /^[A-Za-z0-9-]{3,40}$/, 'ticket id');

function withQuery(path, query) {
  const url = apiUrl(BASE, path);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  return url;
}

// Every page of a list endpoint, following GitLab's x-next-page header. GitLab leaves the header out
// for very large lists; then a short page ends the list.
async function all(path, query = {}) {
  const items = [];
  for (let page = 1; page; ) {
    const response = await get(withQuery(path, { ...query, per_page: PER_PAGE, page }), headers());
    const batch = await json(response);
    if (!Array.isArray(batch)) {
      if (page === 1) return batch;
      fail(EXIT.HTTP, `Page ${page} of ${path} is not a list; the pages read so far are not complete.`);
    }
    items.push(...batch);
    const next = response.headers.get('x-next-page');
    page = next === null ? (batch.length < PER_PAGE ? 0 : page + 1) : Number(next) || 0;
  }
  return items;
}

async function ticketWork(projectPath, tickets) {
  const p = project(projectPath);
  const result = {};
  for (const ticket of tickets.map(ticketId)) {
    const branches = await all(`projects/${p}/repository/branches`, { search: ticket });
    const entry = { branches: [] };
    for (const b of branches) {
      const mrs = await all(`projects/${p}/merge_requests`, { source_branch: b.name, state: 'all' });
      entry.branches.push({
        name: b.name,
        merge_requests: mrs.map((m) => ({
          iid: m.iid, title: m.title, state: m.state, draft: m.draft, source_branch: m.source_branch,
          target_branch: m.target_branch, author: m.author?.username, web_url: m.web_url, updated_at: m.updated_at,
        })),
      });
    }
    if (entry.branches.length === 0) {
      const found = await all('merge_requests', { scope: 'all', state: 'all', search: ticket });
      entry.merge_requests_in_all_projects = found.map((m) => ({
        project_id: m.project_id, iid: m.iid, title: m.title, state: m.state, source_branch: m.source_branch,
        target_branch: m.target_branch, web_url: m.web_url, updated_at: m.updated_at,
      }));
    }
    result[ticket] = entry;
  }
  return result;
}

const resolvedText = (d) => {
  const resolvable = d.notes.filter((n) => n.resolvable);
  if (resolvable.length === 0) return 'not resolvable';
  return resolvable.every((n) => n.resolved) ? 'yes' : 'no';
};

function position(note) {
  const pos = note.position;
  if (note.type !== 'DiffNote' || !pos) return 'general comment';
  return `${pos.new_path}:${pos.new_line ?? '-'} (old: ${pos.old_path}:${pos.old_line ?? '-'})`;
}

function uploadsIn(text) {
  const found = new Map();
  for (const { name, target } of markdownLinks(text)) {
    const m = UPLOADS.exec(target);
    if (m) found.set(`${m[1]}/${m[2]}`, { secret: m[1], file: m[2], name: name || m[2] });
  }
  return [...found.values()];
}

// Tries the API route (GitLab 17.4 and later), then the project's /uploads/ route, both with the token.
async function downloadUpload(p, u) {
  check(u.file, /^[^/\\]{1,200}$/, 'upload name');
  const api = withQuery(`projects/${p}/uploads/${u.secret}/${encodeURIComponent(decodeURIComponent(u.file))}`, {});
  let response = await get(api, headers(), { soft: true });
  if (!response) {
    const web = new URL(`${ORIGIN}/${decodeURIComponent(p)}/uploads/${u.secret}/${u.file}`);
    response = await get(web, headers());
  }
  return saveDownload('gitlab', response, decodeURIComponent(u.file), `${p}/${u.secret}/${u.file}`);
}

async function mrUploads(p, iid) {
  const m = await getJson(withQuery(`projects/${p}/merge_requests/${iid}`, {}), headers());
  const notes = (await all(`projects/${p}/merge_requests/${iid}/discussions`)).flatMap((d) => d.notes).filter((n) => !n.system);
  const found = new Map();
  for (const text of [m.description, ...notes.map((n) => n.body)]) for (const u of uploadsIn(text)) found.set(`${u.secret}/${u.file}`, u);
  return [...found.values()];
}

async function attachments(projectPath, iid) {
  const p = project(projectPath);
  check(iid, /^[0-9]{1,10}$/, 'MR iid');
  const list = await mrUploads(p, iid);
  if (list.length > 50) fail(EXIT.USAGE, `${list.length} attachments; the limit is 50.`);
  const out = [];
  for (const u of list) out.push({ name: u.name, ...(await downloadUpload(p, u)) });
  return out;
}

async function mr(projectPath, iid) {
  const p = project(projectPath);
  check(iid, /^[0-9]{1,10}$/, 'MR iid');
  const m = await getJson(withQuery(`projects/${p}/merge_requests/${iid}`, {}), headers());
  const discussions = await all(`projects/${p}/merge_requests/${iid}/discussions`);
  const system = [];
  const blocks = [];
  for (const d of discussions) {
    const notes = d.notes.filter((n) => !n.system);
    for (const n of d.notes.filter((x) => x.system)) system.push(`- ${n.id}, ${n.created_at}: ${n.body}`);
    if (notes.length === 0) continue;
    const lines = [`### Discussion ${d.id} (resolved: ${resolvedText(d)})`, `- File: ${position(notes[0])}`];
    for (const n of notes) {
      lines.push(
        '',
        `#### Note ${n.id}`,
        `- Author: ${n.author?.username} (${n.author?.name})`,
        `- Created: ${n.created_at}`,
        `- Last updated: ${n.updated_at}`,
        `- Resolved: ${n.resolvable ? (n.resolved ? `yes, by ${n.resolved_by?.username ?? 'unknown'}` : 'no') : 'not resolvable'}`,
        '',
        n.body,
      );
    }
    blocks.push(lines.join('\n'));
  }
  const uploads = new Map();
  for (const text of [m.description, ...discussions.flatMap((d) => d.notes).filter((n) => !n.system).map((n) => n.body)]) {
    for (const u of uploadsIn(text)) uploads.set(`${u.secret}/${u.file}`, u);
  }
  return [
    `## MR !${m.iid} in ${decodeURIComponent(p)}`,
    `- Title: ${m.title}`,
    `- URL: ${m.web_url}`,
    `- State: ${m.state} (draft: ${m.draft ? 'yes' : 'no'})`,
    `- Branches: ${m.source_branch} into ${m.target_branch}`,
    `- Author: ${m.author?.username}`,
    `- Created: ${m.created_at}`,
    `- Last updated: ${m.updated_at}`,
    `- Merged: ${m.merged_at ?? 'no'}`,
    `- Merge status: ${m.detailed_merge_status}`,
    `- Head SHA: ${m.sha}`,
    `- Head pipeline: ${m.head_pipeline?.status ?? 'none'}`,
    `- Read at: ${now()}`,
    '',
    '### Description',
    '',
    m.description || 'none',
    '',
    `### Attachments (${uploads.size}; run \`attachments ${decodeURIComponent(p)} ${m.iid}\` to download them)`,
    '',
    [...uploads.values()].map((u) => `- ${u.name}: /uploads/${u.secret}/${u.file}`).join('\n') || 'none',
    '',
    `## Discussions (${blocks.length}, oldest first)`,
    '',
    blocks.join('\n\n') || 'none',
    '',
    '## System notes',
    '',
    system.join('\n') || 'none',
  ].join('\n');
}

const { positional, options } = parseArgs(process.argv.slice(2), ['all', 'fields', 'limit', 'tail', 'part']);
const [command, ...rest] = positional;
await run(async () => {
  switch (command) {
    case 'get': {
      if (rest.length !== 1) usage(USAGE);
      const data = options.all ? await all(rest[0]) : await body(await get(apiUrl(BASE, rest[0]), headers()));
      print(data, options);
      break;
    }
    case 'ticket-work':
      if (rest.length < 2) usage(USAGE);
      print(await ticketWork(rest[0], rest.slice(1)), options);
      break;
    case 'mr':
      if (rest.length !== 2) usage(USAGE);
      print(await mr(rest[0], rest[1]), options);
      break;
    case 'attachments':
      if (rest.length !== 2) usage(USAGE);
      print(await attachments(rest[0], rest[1]), options);
      break;
    default:
      usage(USAGE);
  }
});
