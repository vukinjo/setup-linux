// Read-only GitLab client for the gitlab agent, against <GITLAB_URL>/api/v4 with $GITLAB_TOKEN.
// GITLAB_URL is the https address of the GitLab instance (default https://gitlab.com):
//   get <path> [--all] [--fields a,b.c] [--limit N] [--tail N]
//       any API path below /api/v4 (e.g. 'projects/group%2Fsubgroup%2Fproject/merge_requests?state=opened');
//       --all reads every page (at most 20), --tail N keeps the last N lines of a text answer such as a
//       job trace. A path that can answer with secrets (CI/CD variables, tokens, runners, ...) is refused.
//   ticket-work <project> <ticket> [<ticket>...]
//       for each ticket id: the branches whose name holds it and their MRs, the other MRs of the
//       project that mention it, and, when the project has none, the MRs that mention it in all projects
//   mr <project> <iid>
//       the full MR read (header, description, attachments, discussions, system notes), saved to
//       <tmp>/agent-output/gitlab/; prints the header, with the issues and MRs it refers to, and that path
//   issue <project> <iid>
//       the same for an issue
//   attachments <project> <iid> / issue-attachments <project> <iid>
//       downloads the files linked in the MR or issue description and notes (/uploads/...) to a
//       local folder; prints the local path of each
// <project> is a path (group/subgroup/project) or a numeric id.
// Exit 110: bad arguments, 111: GITLAB_TOKEN not set, 112: GitLab answered with an error.
import { apiUrl, body, check, EXIT, fail, get, getJson, json, markdownLinks, now, parseArgs, print, run, saveDownload, saveText, token, usage } from './agent-http.js';

// The GitLab instance: $GITLAB_URL, a plain https URL (a path prefix is allowed), default https://gitlab.com.
const ORIGIN = gitlabUrl(process.env.GITLAB_URL || 'https://gitlab.com');
const BASE = `${ORIGIN}/api/v4/`;

/**
 * Escapes a text for use as a literal in a regular expression.
 * @param {string} s
 * @returns {string}
 */
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
// Uploads linked in a text: /uploads/<32 hex>/<name>, relative or under this GitLab instance.
const UPLOADS = new RegExp(`^(?:${escapeRe(ORIGIN)}(?:/[A-Za-z0-9_./-]+?)?)?/uploads/([0-9a-f]{32})/([^/?#]+)$`);

/**
 * Checks GITLAB_URL: a plain https URL, with an optional path prefix and no credentials, query or
 * hash. Stops the script with {@link EXIT.USAGE} when it is not.
 * @param {string} value
 * @returns {string} The origin and path, without a trailing `/`.
 */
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
const MAX_PAGES = 20;
const MAX_REFS = 30;
const MAX_FILES = 50;
const USAGE = 'gitlab-get.js get <path> [--all] [--fields a,b] [--limit N] [--tail N] | ticket-work <project> <ticket>... | mr <project> <iid> | issue <project> <iid> | attachments <project> <iid> | issue-attachments <project> <iid>';

/**
 * The request headers with the token.
 * @returns {Record<string, string>}
 */
const headers = () => ({ 'PRIVATE-TOKEN': token('GITLAB_TOKEN') });
const PROJECT = /^([0-9]+|[A-Za-z0-9_.-]+(\/[A-Za-z0-9_.-]+)+)$/;

/**
 * Checks a project argument and encodes it for a path segment.
 * @param {string} p A path (group/subgroup/project) or a numeric id.
 * @returns {string} For example `group%2Fproject`.
 */
const project = (p) => encodeURIComponent(check(p, PROJECT, 'project'));

/**
 * Checks a ticket id argument.
 * @param {string} t
 * @returns {string}
 */
const ticketId = (t) => check(t, /^[A-Za-z0-9-]{3,40}$/, 'ticket id');

/**
 * Checks an MR or issue iid argument.
 * @param {string} iid
 * @param {string} what The name of the value for the error message.
 * @returns {string}
 */
const iidOf = (iid, what) => check(iid, /^[0-9]{1,10}$/, what);

/**
 * Writes a note for the agent to stderr.
 * @param {string} text
 * @returns {void}
 */
const note = (text) => process.stderr.write(`Note: ${text}\n`);

/**
 * The URL of an API path, with query parameters set (they replace the same names in the path).
 * @param {string} path The API path below /api/v4.
 * @param {Record<string, string | number>} query
 * @returns {URL}
 */
function withQuery(path, query) {
  const url = apiUrl(BASE, path);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  return url;
}

// Path segments that can answer with secrets: CI/CD variables (also of pipeline schedules), deploy,
// access and trigger tokens, runners, CI secure files. `admin/` is refused as a whole. Each segment is
// decoded first, as GitLab decodes it, so `%76ariables` is refused too; a project path `a%2Fvariables`
// decodes to one segment `a/variables` and is not.
const SECRET_SEGMENTS = new Set(['variables', 'deploy_tokens', 'access_tokens', 'personal_access_tokens', 'impersonation_tokens', 'runners', 'triggers', 'pipeline_schedules', 'secure_files']);

/**
 * Refuses a path that can answer with secrets (see {@link SECRET_SEGMENTS}) or is below `admin/`.
 * Stops the script with {@link EXIT.USAGE} for a refused path.
 * @param {string} path The API path that the caller gave.
 * @returns {string} The path.
 */
function allowedPath(path) {
  const url = apiUrl(BASE, path);
  const segments = url.pathname
    .slice(new URL(BASE).pathname.length)
    .split('/')
    .map((s) => {
      try {
        return decodeURIComponent(s).toLowerCase();
      } catch {
        return fail(EXIT.USAGE, `Path ${path} has an invalid %-escape.`);
      }
    });
  if (segments[0] === 'admin' || segments.some((s) => SECRET_SEGMENTS.has(s))) {
    fail(EXIT.USAGE, `Path ${path} can answer with secrets (CI/CD variables, tokens, runners, schedules or secure files); it is refused.`);
  }
  return path;
}

/**
 * Every page of a list endpoint, following GitLab's x-next-page header, at most `maxPages` pages.
 * GitLab leaves the header out for very large lists; then a short page ends the list. When the cap
 * stops the read, the list gets `more = true` and a note goes to stderr.
 * @param {string} path The API path.
 * @param {Record<string, string | number>} [query] Query parameters.
 * @param {number} [maxPages] The most pages to read.
 * @returns {Promise<any>} The joined list; the answer itself when it is not a list.
 */
async function all(path, query = {}, maxPages = MAX_PAGES) {
  const items = [];
  for (let page = 1; page; ) {
    if (page > maxPages) {
      items.more = true;
      note(`stopped after ${maxPages} page(s) (${items.length} items) of ${path}; there are more. Narrow the query.`);
      break;
    }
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

/**
 * A GET whose failure does not stop the read: null instead of the exit.
 * @param {string} path The API path.
 * @returns {Promise<any | null>}
 */
async function softJson(path) {
  const response = await get(withQuery(path, {}), headers(), { soft: true });
  return response ? json(response) : null;
}

/**
 * The fields of an MR that `ticket-work` prints.
 * @param {object} m An MR from the API.
 * @returns {object}
 */
const mrBrief = (m) => ({
  reference: m.references?.full ?? `!${m.iid}`, iid: m.iid, title: m.title, state: m.state, draft: m.draft,
  source_branch: m.source_branch, target_branch: m.target_branch, author: m.author?.username, web_url: m.web_url, updated_at: m.updated_at,
});

/**
 * The `ticket-work` command: for each ticket id, the branches whose name holds it and their MRs, the
 * other MRs of the project that mention it, and, when the project has none, the MRs that mention it
 * in all projects (first page only).
 * @param {string} projectPath The project argument.
 * @param {string[]} tickets The ticket id arguments.
 * @returns {Promise<Record<string, object>>} One entry per ticket id.
 */
async function ticketWork(projectPath, tickets) {
  const p = project(projectPath);
  const result = {};
  for (const ticket of tickets.map(ticketId)) {
    const listed = new Set();
    const entry = { branches: [] };
    for (const b of await all(`projects/${p}/repository/branches`, { search: ticket })) {
      const mrs = await all(`projects/${p}/merge_requests`, { source_branch: b.name, state: 'all' });
      for (const m of mrs) listed.add(m.id);
      entry.branches.push({ name: b.name, merge_requests: mrs.map(mrBrief) });
    }
    // MRs whose title or description holds the ticket id, from any branch.
    const mentioning = (await all(`projects/${p}/merge_requests`, { search: ticket, state: 'all' })).filter((m) => !listed.has(m.id));
    entry.other_merge_requests_mentioning_it = mentioning.map(mrBrief);
    if (listed.size === 0 && mentioning.length === 0) {
      // On gitlab.com this search can include public projects, so only the first page is read.
      const found = await all('merge_requests', { scope: 'all', state: 'all', search: ticket }, 1);
      entry.merge_requests_in_all_projects = found.map(mrBrief);
      if (found.more) entry.note = `only the first ${PER_PAGE} MRs found in all projects are listed`;
    }
    result[ticket] = entry;
  }
  return result;
}

/**
 * The resolved state of a discussion.
 * @param {{ notes: object[] }} d A discussion.
 * @returns {'yes' | 'no' | 'not resolvable'}
 */
const resolvedText = (d) => {
  const resolvable = d.notes.filter((n) => n.resolvable);
  if (resolvable.length === 0) return 'not resolvable';
  return resolvable.every((n) => n.resolved) ? 'yes' : 'no';
};

/**
 * The file and line of a diff note; a multi-line note gives its line range.
 * @param {object} n A note.
 * @returns {string} The new and old place, or `general comment` for a note that is not on the diff.
 */
function position(n) {
  const pos = n.position;
  if (n.type !== 'DiffNote' || !pos) return 'general comment';
  const line = (side) => {
    const start = pos.line_range?.start?.[`${side}_line`];
    const end = pos.line_range?.end?.[`${side}_line`];
    return start && end && start !== end ? `${start}-${end}` : (pos[`${side}_line`] ?? '-');
  };
  return `${pos.new_path}:${line('new')} (old: ${pos.old_path}:${line('old')})`;
}

/**
 * The usernames of users, comma-separated.
 * @param {{ username: string }[] | null | undefined} users
 * @returns {string} The usernames, or `none`.
 */
const names = (users) => (users ?? []).map((u) => u.username).join(', ') || 'none';

/**
 * The notes of the discussions that people wrote, without the system notes.
 * @param {{ notes: object[] }[]} discussions
 * @returns {object[]}
 */
const userNotes = (discussions) => discussions.flatMap((d) => d.notes).filter((n) => !n.system);

/**
 * The discussions as Markdown blocks, oldest first, and the system notes apart.
 * @param {{ id: string, notes: object[] }[]} discussions
 * @returns {{ blocks: string[], system: string[] }}
 */
function discussionsMarkdown(discussions) {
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
  return { blocks, system };
}

/**
 * @typedef {object} Upload
 * @property {string} secret The 32 hex characters of the upload path.
 * @property {string} file The file name as in the link, %-encoded.
 * @property {string} name The link text, or the file name.
 */

/**
 * The uploads that the Markdown links of a text point to, each once (see {@link UPLOADS}).
 * @param {string | null | undefined} text
 * @returns {Upload[]}
 */
function uploadsIn(text) {
  const found = new Map();
  for (const { name, target } of markdownLinks(text)) {
    const m = UPLOADS.exec(target);
    if (m) found.set(`${m[1]}/${m[2]}`, { secret: m[1], file: m[2], name: name || m[2] });
  }
  return [...found.values()];
}

/**
 * The uploads in the description and the user notes, each once.
 * @param {{ description?: string }} item An MR or issue.
 * @param {{ notes: object[] }[]} discussions
 * @returns {Upload[]}
 */
function uploadsOf(item, discussions) {
  const found = new Map();
  for (const text of [item.description, ...userNotes(discussions).map((n) => n.body)]) {
    for (const u of uploadsIn(text)) found.set(`${u.secret}/${u.file}`, u);
  }
  return [...found.values()];
}

/**
 * Downloads one upload. Tries the API route (GitLab 17.4 and later), then the project's web /uploads/
 * route, both with the token. The web route uses the project's web address from the item's web_url,
 * which a numeric project id does not give.
 * @param {string} p The encoded project.
 * @param {string} webUrl The web_url of the MR or issue.
 * @param {Upload} u
 * @returns {Promise<import('./agent-http.js').Download>}
 */
async function downloadUpload(p, webUrl, u) {
  check(u.file, /^[^/\\]{1,200}$/, 'upload name');
  const api = withQuery(`projects/${p}/uploads/${u.secret}/${encodeURIComponent(decodeURIComponent(u.file))}`, {});
  let response = await get(api, headers(), { soft: true });
  if (!response) {
    note(`the API upload route failed for ${u.file} (it needs GitLab 17.4 or later); trying the web route.`);
    const web = new URL(`${webUrl.replace(/\/-\/.*$/, '')}/uploads/${u.secret}/${u.file}`);
    if (web.origin !== new URL(ORIGIN).origin) fail(EXIT.HTTP, `web_url ${webUrl} is not on ${ORIGIN}.`);
    response = await get(web, headers());
  }
  return saveDownload('gitlab', response, decodeURIComponent(u.file), `${p}/${u.secret}/${u.file}`);
}

/**
 * The `attachments` and `issue-attachments` commands: downloads the uploads in the description and
 * notes. Stops the script with {@link EXIT.USAGE} when there are more than {@link MAX_FILES}.
 * @param {'merge_requests' | 'issues'} kind
 * @param {string} projectPath The project argument.
 * @param {string} iid The iid argument.
 * @returns {Promise<({ name: string } & import('./agent-http.js').Download)[]>}
 */
async function attachments(kind, projectPath, iid) {
  const p = project(projectPath);
  iidOf(iid, kind === 'issues' ? 'issue iid' : 'MR iid');
  const path = `projects/${p}/${kind}/${iid}`;
  const item = await getJson(withQuery(path, {}), headers());
  const list = uploadsOf(item, await all(`${path}/discussions`));
  if (list.length > MAX_FILES) fail(EXIT.USAGE, `${list.length} attachments; the limit is ${MAX_FILES}.`);
  const out = [];
  for (const u of list) out.push({ name: u.name, ...(await downloadUpload(p, item.web_url, u)) });
  return out;
}

// References in a text, outside code: issue and MR links on this instance, `#12`, `!12`,
// `group/project#12` and `group/project!12`; and ClickUp task links.
const CODE = /```[\s\S]*?```|`[^`\n]*`/g;
const REF_URL = new RegExp(`${escapeRe(ORIGIN)}/([A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)+)/-/(issues|merge_requests|work_items)/([0-9]{1,10})`, 'g');
const REF_SHORT = /(?<![A-Za-z0-9_&/#!.-])((?:[A-Za-z0-9_.-]+\/)+[A-Za-z0-9_.-]+)?([#!])([0-9]{1,10})(?![A-Za-z0-9_])/g;
const CLICKUP_LINK = /https?:\/\/app\.clickup\.com\/t\/(?:[0-9]+\/)?([A-Za-z0-9]+)(?![\w-]|\/\w)/g;   // not custom ids (ABC-123)

/**
 * @typedef {object} Ref
 * @property {string} project The project path.
 * @property {'#' | '!'} sym `#` for an issue, `!` for an MR.
 * @property {string} iid
 * @property {Set<string>} where The places it is in.
 */

/**
 * The issues and MRs (and ClickUp tasks) that the sources refer to, each with the places it is in.
 * `current` is the project of the item, for `#12` and `!12`; `self` is the item's own reference.
 * @param {{ text: string | null | undefined, where: string }[]} sources
 * @param {string} current
 * @param {string} self For example `group/project!12`.
 * @returns {{ refs: Ref[], clickup: { id: string, where: Set<string> }[] }}
 */
function references(sources, current, self) {
  const refs = new Map();
  const clickup = new Map();
  const add = (map, key, value, where) => {
    if (!map.has(key)) map.set(key, { ...value, where: new Set() });
    map.get(key).where.add(where);
  };
  const ref = (proj, sym, iid, where) => add(refs, `${proj}${sym}${iid}`, { project: proj, sym, iid }, where);
  for (const { text, where } of sources) {
    const plain = String(text ?? '').replace(CODE, ' ');
    for (const m of plain.matchAll(REF_URL)) ref(m[1], m[2] === 'merge_requests' ? '!' : '#', m[3], where);
    for (const m of plain.matchAll(REF_SHORT)) ref(m[1] ?? current, m[2], m[3], where);
    for (const m of plain.matchAll(CLICKUP_LINK)) add(clickup, m[1], { id: m[1] }, where);
  }
  refs.delete(self);
  return { refs: [...refs.values()], clickup: [...clickup.values()] };
}

/**
 * The places of a reference as text.
 * @param {Set<string>} where
 * @returns {string} For example `in description, note 123`.
 */
const places = (where) => `in ${[...where].join(', ')}`;

/**
 * One line per reference with the title and state, read once each, at most MAX_REFS. A reference
 * this token cannot read does not stop the read; the line says so.
 * @param {Ref[]} refs
 * @returns {Promise<string[]>}
 */
async function refLines(refs) {
  const lines = [];
  for (const [i, r] of refs.entries()) {
    const label = `${r.project}${r.sym}${r.iid}`;
    if (i >= MAX_REFS) {
      lines.push(`  - ${label}: (not read; only the first ${MAX_REFS} references are read), ${places(r.where)}`);
      continue;
    }
    const path = `projects/${encodeURIComponent(r.project)}/${r.sym === '!' ? 'merge_requests' : 'issues'}/${r.iid}`;
    const x = await softJson(path);
    const text = x ? `${x.title} (${x.state}${x.draft ? ', draft' : ''})` : `(could not be read; run \`get ${path}\` for the error)`;
    lines.push(`  - ${label}: ${text}, ${places(r.where)}`);
  }
  return lines;
}

/**
 * The reference lines of the header: issues and MRs with their state, and ClickUp tasks.
 * @param {{ description?: string }} item An MR or issue.
 * @param {{ notes: object[] }[]} discussions
 * @param {string} current The project path of the item.
 * @param {string} self The item's own reference.
 * @returns {Promise<string[]>}
 */
async function referenceHeader(item, discussions, current, self) {
  const sources = [
    { text: item.description, where: 'description' },
    ...discussions.flatMap((d) => d.notes).map((n) => ({ text: n.body, where: `${n.system ? 'system note' : 'note'} ${n.id}` })),
  ];
  const { refs, clickup } = references(sources, current, self);
  return [
    `- Referenced issues and MRs (in the description and notes): ${refs.length || 'none'}`,
    ...(await refLines(refs)),
    `- Referenced ClickUp tasks (read them with the clickup agent): ${clickup.map((c) => `${c.id} ${places(c.where)}`).join('; ') || 'none'}`,
  ];
}

/**
 * Saves the full read to <tmp>/agent-output/gitlab/<name> and returns the header with the path. The
 * agent gives the header and the path; the caller reads the file, so a long read is not retyped.
 * @param {string} name The file name, from {@link fileName}.
 * @param {string[]} header The header lines.
 * @param {string[]} sections The lines after the header, from {@link bodySections}.
 * @returns {string} The header and the path line.
 */
function saveRead(name, header, sections) {
  const full = [...header, ...sections].join('\n');
  const path = saveText('gitlab', name, `${full}\n`);
  return [...header, `- Full read (description, attachments, discussions, system notes): ${path} (${full.length} characters)`].join('\n');
}

/**
 * The lines of a full read after the header: description, attachments, discussions, system notes.
 * @param {{ description?: string }} item An MR or issue.
 * @param {Upload[]} uploads
 * @param {string[]} blocks The discussion blocks from {@link discussionsMarkdown}.
 * @param {string[]} system The system note lines from {@link discussionsMarkdown}.
 * @param {string} attachmentsCommand The command that downloads the attachments.
 * @returns {string[]}
 */
function bodySections(item, uploads, blocks, system, attachmentsCommand) {
  return [
    '',
    '### Description',
    '',
    item.description || 'none',
    '',
    `### Attachments (${uploads.length}; run \`${attachmentsCommand}\` to download them)`,
    '',
    uploads.map((u) => `- ${u.name}: /uploads/${u.secret}/${u.file}`).join('\n') || 'none',
    '',
    `## Discussions (${blocks.length}, oldest first)`,
    '',
    blocks.join('\n\n') || 'none',
    '',
    '## System notes',
    '',
    system.join('\n') || 'none',
  ];
}

/**
 * The file name of a full read, from checked values.
 * @param {string} kind `mr` or `issue`.
 * @param {string} name The project path.
 * @param {number | string} iid
 * @returns {string} For example `mr-group_project-12.md`.
 */
const fileName = (kind, name, iid) => `${kind}-${name.replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '')}-${iid}.md`;

/**
 * The number of discussion blocks, with a note when the page cap stopped the read.
 * @param {string[]} blocks
 * @param {any[] & { more?: boolean }} discussions The list from {@link all}.
 * @returns {string}
 */
const discussionCount = (blocks, discussions) => `${blocks.length}${discussions.more ? ' (only the first pages; there are more)' : ''}`;

/**
 * The `mr` command: the full MR read (header, description, attachments, discussions, system notes),
 * saved to a file.
 * @param {string} projectPath The project argument.
 * @param {string} iid The MR iid argument.
 * @returns {Promise<string>} The header with the path of the full read.
 */
async function mr(projectPath, iid) {
  const p = project(projectPath);
  iidOf(iid, 'MR iid');
  const name = decodeURIComponent(p);
  const path = `projects/${p}/merge_requests/${iid}`;
  const m = await getJson(withQuery(path, {}), headers());
  const discussions = await all(`${path}/discussions`);
  const approvals = await softJson(`${path}/approvals`);
  const closes = await softJson(`${path}/closes_issues`);
  const { blocks, system } = discussionsMarkdown(discussions);
  const uploads = uploadsOf(m, discussions);
  const header = [
    `## MR !${m.iid} in ${name}`,
    `- Title: ${m.title}`,
    `- URL: ${m.web_url}`,
    `- State: ${m.state} (draft: ${m.draft ? 'yes' : 'no'})`,
    `- Branches: ${m.source_branch} into ${m.target_branch}`,
    `- Author: ${m.author?.username}`,
    `- Assignees: ${names(m.assignees)}`,
    `- Reviewers: ${names(m.reviewers)}`,
    `- Labels: ${(m.labels ?? []).join(', ') || 'none'}`,
    `- Milestone: ${m.milestone?.title ?? 'none'}`,
    `- Created: ${m.created_at}`,
    `- Last updated: ${m.updated_at}`,
    `- Merged: ${m.merged_at ? `${m.merged_at} by ${m.merged_by?.username ?? m.merge_user?.username ?? 'unknown'}` : 'no'}`,
    `- Closed: ${m.closed_at ? `${m.closed_at} by ${m.closed_by?.username ?? 'unknown'}` : 'no'}`,
    `- Merge status: ${m.detailed_merge_status}`,
    `- Approvals: ${approvals ? `approved by ${names((approvals.approved_by ?? []).map((a) => a.user))}; ${approvals.approvals_left ?? 0} more required` : 'not available'}`,
    `- Changed files: ${m.changes_count ?? 'unknown'}`,
    `- Head SHA: ${m.sha}`,
    `- Head pipeline: ${m.head_pipeline ? `${m.head_pipeline.status} ${m.head_pipeline.web_url}` : 'none'}`,
    `- Closes issues: ${closes ? closes.map((i) => `${i.references?.full ?? `#${i.iid}`}: ${i.title} (${i.state})`).join('; ') || 'none' : 'not available'}`,
    ...(await referenceHeader(m, discussions, name, `${name}!${m.iid}`)),
    `- Discussions: ${discussionCount(blocks, discussions)}`,
    `- Attachments: ${uploads.length}`,
    `- Read at: ${now()}`,
  ];
  return saveRead(fileName('mr', name, m.iid), header, bodySections(m, uploads, blocks, system, `attachments ${name} ${m.iid}`));
}

/**
 * The `issue` command: the full issue read (header, description, attachments, discussions, system
 * notes), saved to a file.
 * @param {string} projectPath The project argument.
 * @param {string} iid The issue iid argument.
 * @returns {Promise<string>} The header with the path of the full read.
 */
async function issue(projectPath, iid) {
  const p = project(projectPath);
  iidOf(iid, 'issue iid');
  const name = decodeURIComponent(p);
  const path = `projects/${p}/issues/${iid}`;
  const i = await getJson(withQuery(path, {}), headers());
  const discussions = await all(`${path}/discussions`);
  const related = await softJson(`${path}/related_merge_requests`);
  const links = await softJson(`${path}/links`);
  const { blocks, system } = discussionsMarkdown(discussions);
  const uploads = uploadsOf(i, discussions);
  const tasks = i.task_completion_status;
  const header = [
    `## Issue #${i.iid} in ${name}`,
    `- Title: ${i.title}`,
    `- URL: ${i.web_url}`,
    `- Type: ${i.issue_type ?? i.type ?? 'issue'}`,
    `- State: ${i.state}${i.closed_at ? ` (closed ${i.closed_at} by ${i.closed_by?.username ?? 'unknown'})` : ''}`,
    `- Confidential: ${i.confidential ? 'yes' : 'no'}`,
    `- Author: ${i.author?.username}`,
    `- Assignees: ${names(i.assignees)}`,
    `- Labels: ${(i.labels ?? []).join(', ') || 'none'}`,
    `- Milestone: ${i.milestone?.title ?? 'none'}`,
    `- Due date: ${i.due_date ?? 'none'}`,
    `- Created: ${i.created_at}`,
    `- Last updated: ${i.updated_at}`,
    `- Tasks: ${tasks?.count ? `${tasks.completed_count} of ${tasks.count} done` : 'none'}`,
    `- Linked issues: ${links ? links.map((l) => `${l.link_type} ${l.references?.full ?? `#${l.iid}`}: ${l.title} (${l.state})`).join('; ') || 'none' : 'not available'}`,
    `- Related MRs: ${related ? related.map((m) => `${m.references?.full ?? `!${m.iid}`}: ${m.title} (${m.state}${m.draft ? ', draft' : ''})`).join('; ') || 'none' : 'not available'}`,
    ...(await referenceHeader(i, discussions, name, `${name}#${i.iid}`)),
    `- Discussions: ${discussionCount(blocks, discussions)}`,
    `- Attachments: ${uploads.length}`,
    `- Read at: ${now()}`,
  ];
  return saveRead(fileName('issue', name, i.iid), header, bodySections(i, uploads, blocks, system, `issue-attachments ${name} ${i.iid}`));
}

const { positional, options } = parseArgs(process.argv.slice(2), ['all', 'fields', 'limit', 'tail', 'part']);
const [command, ...rest] = positional;
await run(async () => {
  switch (command) {
    case 'get': {
      if (rest.length !== 1) usage(USAGE);
      const path = allowedPath(rest[0]);
      if (options.all) {
        print(await all(path), options);
        break;
      }
      const response = await get(apiUrl(BASE, path), headers());
      const next = response.headers.get('x-next-page');
      const total = response.headers.get('x-total');
      print(await body(response), options);
      if (next) note(`this is one page; more exist${total ? ` (${total} items in all)` : ''}. Run with --all for every page, or add page=${next} to the path.`);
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
    case 'issue':
      if (rest.length !== 2) usage(USAGE);
      print(await issue(rest[0], rest[1]), options);
      break;
    case 'attachments':
      if (rest.length !== 2) usage(USAGE);
      print(await attachments('merge_requests', rest[0], rest[1]), options);
      break;
    case 'issue-attachments':
      if (rest.length !== 2) usage(USAGE);
      print(await attachments('issues', rest[0], rest[1]), options);
      break;
    default:
      usage(USAGE);
  }
});
