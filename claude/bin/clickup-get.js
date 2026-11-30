// Read-only ClickUp client for the clickup agent, with $CLICKUP_TOKEN:
//   task <id> [--fields a,b.c]   one task, with the description as Markdown
//   comments <id>                every comment and threaded reply, as Markdown, oldest first
//   ticket <id>                  the task, its parent, dependencies and linked tasks with their
//                                status, its attachments, and every comment and reply, in the agent's output form
//   attachments <id>             downloads the task's attachments and those in its comments to a
//                                local folder; prints the local path of each
//   download <url>               downloads one attachment URL (https, a clickup.com host)
// <id> is a ClickUp id (86c1abcd) or a custom id (ABC-123), looked up in workspace $CLICKUP_TEAM_ID.
// Exit 110: bad arguments, 111: CLICKUP_TOKEN (or CLICKUP_TEAM_ID for a custom id) not set, 112: ClickUp answered with an error.
import { check, fail, EXIT, get, getJson, httpsUrl, isoSeconds, nameFromUrl, now, parseArgs, print, run, saveDownload, token, usage } from './agent-http.js';

const BASE = 'https://api.clickup.com/api/v2/';
const PAGE = 25;
const USAGE = 'clickup-get.js task <id> [--fields a,b] | comments <id> | ticket <id> | attachments <id> | download <url>';
const MAX_FILES = 50;

const headers = () => ({ Authorization: token('CLICKUP_TOKEN') });

function taskId(id) {
  if (/^[A-Za-z0-9]{1,32}$/.test(id ?? '')) return { id, query: [] };
  if (/^[A-Za-z0-9]{1,16}-[0-9]{1,10}$/.test(id ?? '')) return { id, query: ['custom_task_ids=true', `team_id=${token('CLICKUP_TEAM_ID')}`] };
  return fail(EXIT.USAGE, `Invalid task id: ${id ?? '(missing)'}. Use a ClickUp id such as 86c1abcd or a custom id such as ABC-123.`);
}

function url(path, query = []) {
  const u = new URL(path, BASE);
  for (const q of query) {
    const [k, v] = q.split('=');
    u.searchParams.set(k, v);
  }
  return u;
}

async function task(id) {
  const t = taskId(id);
  return getJson(url(`task/${t.id}`, [...t.query, 'include_markdown_description=true']), headers());
}

// Every top-level comment (all pages), newest first as ClickUp returns them. A comment already
// read is skipped, in case a page starts with the comment its cursor named.
async function topComments(id) {
  const t = taskId(id);
  const all = [];
  const seen = new Set();
  let start = [];
  for (;;) {
    const page = (await getJson(url(`task/${t.id}/comment`, [...t.query, ...start]), headers())).comments ?? [];
    const fresh = page.filter((c) => !seen.has(c.id));
    for (const c of fresh) seen.add(c.id);
    all.push(...fresh);
    if (page.length < PAGE || fresh.length === 0) return all;
    const last = page[page.length - 1];
    start = [`start=${last.date}`, `start_id=${last.id}`];
  }
}

async function replies(commentId) {
  check(String(commentId), /^[0-9]{1,32}$/, 'comment id');
  return (await getJson(url(`comment/${commentId}/reply`), headers())).comments ?? [];
}

// The file an image or attachment part of a comment points to, or null for any other part.
function partFile(part) {
  if (part.type !== 'image' && part.type !== 'attachment') return null;
  const f = part.image ?? part.attachment ?? part;
  return f.url ? { title: f.title ?? f.name ?? nameFromUrl(f.url), url: f.url } : null;
}

// The formatted `comment` parts as Markdown. Block attributes sit on the "\n" part that ends a line.
function inline(part) {
  const a = part.attributes ?? {};
  const t = part.text ?? '';
  if (part.type === 'tag') return t;
  if (part.type === 'link_mention') return part.link_mention?.url ?? t;
  if (part.type === 'task_mention') return part.task_mention?.task_id ?? t;
  const file = partFile(part);
  if (file) return `${part.type === 'image' ? '!' : ''}[${file.title}](${file.url})`;
  if (part.type) return `${t}[unknown part: ${part.type}]`;
  let s = t;
  if (a.code) s = `\`${s}\``;
  if (a.bold) s = `**${s}**`;
  if (a.italic) s = `*${s}*`;
  if (a.strike) s = `~~${s}~~`;
  if (a.link) s = `[${s}](${a.link})`;
  return s;
}

const isBlock = (p) => p.text === '\n' && ['list', 'code-block', 'header', 'blockquote', 'indent'].some((k) => k in (p.attributes ?? {}));

function lineText(t, a = {}) {
  const indent = '  '.repeat(a.indent ?? 0);
  if (a.list) return `${indent}${{ ordered: '1. ', checked: '- [x] ', unchecked: '- [ ] ' }[a.list.list] ?? '- '}${t}`;
  if (typeof a.header === 'number') return `${'#'.repeat(a.header)} ${t}`;
  if (a.blockquote) return `> ${t}`;
  return t;
}

export function toMarkdown(parts = []) {
  const lines = [];
  let cur = '';
  for (const p of parts) {
    if (isBlock(p)) {
      lines.push({ t: cur, a: p.attributes });
      cur = '';
      continue;
    }
    const pieces = inline(p).split('\n');
    cur += pieces[0];
    for (const piece of pieces.slice(1)) {
      lines.push({ t: cur, a: null });
      cur = piece;
    }
  }
  if (cur !== '') lines.push({ t: cur, a: null });
  const out = [];
  let code = null;
  for (const { t, a } of lines) {
    const lang = a?.['code-block']?.['code-block'] ?? null;
    if (lang !== null) {
      if (code === null) out.push(`\`\`\`${lang === 'plain' ? '' : lang}`);
      out.push(t);
      code = lang;
      continue;
    }
    if (code !== null) {
      out.push('```');
      code = null;
    }
    out.push(lineText(t, a ?? {}));
  }
  if (code !== null) out.push('```');
  return out.join('\n');
}

const iso = (ms) => (ms ? isoSeconds(String(ms)) : 'none');
const author = (c) => c.user?.username ?? 'unknown';

// Every comment oldest first, each with its replies oldest first.
async function thread(id) {
  const comments = (await topComments(id)).reverse();
  for (const c of comments) c.replies = c.reply_count > 0 ? (await replies(c.id)).sort((x, y) => Number(x.date) - Number(y.date)) : [];
  return comments;
}

function threadMarkdown(comments) {
  return comments
    .map((c) => {
      const head = [`### Comment ${c.id}`, `- Author: ${author(c)}`, `- Created: ${iso(c.date)}`, '- Last updated: not given', `- Replies: ${c.replies.length}`, '', toMarkdown(c.comment)];
      const reps = c.replies.map((r) => ['', `#### Reply ${r.id}`, `- Author: ${author(r)}`, `- Created: ${iso(r.date)}`, '', toMarkdown(r.comment)].join('\n'));
      return [...head, ...reps].join('\n');
    })
    .join('\n\n');
}

// The task's own attachments and the files in its comments and replies, each once.
async function attachmentList(id, t) {
  const found = new Map();
  const add = (title, url, where) => url && !found.has(url) && found.set(url, { title, url, where });
  for (const a of t.attachments ?? []) add(a.title ?? nameFromUrl(a.url), a.url, 'task');
  for (const c of await thread(id)) {
    for (const x of [c, ...c.replies]) {
      for (const p of x.comment ?? []) {
        const f = partFile(p);
        if (f) add(f.title, f.url, `comment ${x.id}`);
      }
      for (const a of x.attachments ?? []) add(a.title ?? nameFromUrl(a.url), a.url, `comment ${x.id}`);
    }
  }
  return [...found.values()];
}

// Attachment URLs are pre-signed links on ClickUp hosts; no token is sent to them.
const attachmentHost = (h) => h === 'clickup.com' || h.endsWith('.clickup.com') || h.endsWith('.clickup-attachments.com');

async function downloadOne(url, title) {
  const u = httpsUrl(url, attachmentHost, 'attachment URL');
  return saveDownload('clickup', await get(u, {}, { bareRedirect: true }), title ?? nameFromUrl(u), u);
}

async function attachments(id) {
  const list = await attachmentList(id, await task(id));
  if (list.length > MAX_FILES) fail(EXIT.USAGE, `${list.length} attachments; the limit is ${MAX_FILES}. Use download <url> for the ones you need.`);
  const out = [];
  for (const a of list) out.push({ title: a.title, where: a.where, ...(await downloadOne(a.url, a.title)) });
  return out;
}

const brief = async (id) => {
  const t = await task(id);
  return `${t.id}: ${t.name} (${t.status?.status ?? 'unknown'})`;
};

async function ticket(id) {
  const t = await task(id);
  const comments = await thread(id);
  const parent = t.parent ? await brief(t.parent) : 'none';
  const deps = [];
  for (const d of t.dependencies ?? []) {
    // A dependency says `task_id` depends on (waits on) `depends_on`; this task is on either side.
    const waits = d.task_id === t.id;
    deps.push(`${waits ? 'waits on' : 'blocks'} ${await brief(waits ? d.depends_on : d.task_id)}`);
  }
  const links = [];
  for (const l of t.linked_tasks ?? []) links.push(await brief(l.task_id === t.id ? l.link_id : l.task_id));
  const files = await attachmentList(id, t);
  const description = t.markdown_description || (t.description ? `${t.description}\n\n(formatting not available)` : 'none');
  return [
    `## Ticket ${t.id} (${t.custom_id ?? 'none'})`,
    `- Name: ${t.name}`,
    `- URL: ${t.url}`,
    `- Status: ${t.status?.status ?? 'unknown'}`,
    `- List: ${t.list?.name ?? 'none'}`,
    `- Created: ${iso(t.date_created)} by ${t.creator?.username ?? 'unknown'}`,
    `- Last updated: ${iso(t.date_updated)}`,
    `- Assignees: ${(t.assignees ?? []).map((a) => a.username).join(', ') || 'none'}`,
    `- Tags: ${(t.tags ?? []).map((g) => g.name).join(', ') || 'none'}`,
    `- Parent: ${parent}`,
    `- Dependencies: ${deps.join('; ') || 'none'}`,
    `- Linked tasks: ${links.join('; ') || 'none'}`,
    `- Read at: ${now()}`,
    '',
    '### Description',
    '',
    description,
    '',
    `### Attachments (${files.length}; run \`attachments ${t.id}\` to download them)`,
    '',
    files.map((f) => `- ${f.title} (${f.where}): ${f.url}`).join('\n') || 'none',
    '',
    `## Comments (${comments.length}, oldest first)`,
    '',
    threadMarkdown(comments),
  ].join('\n');
}

const { positional, options } = parseArgs(process.argv.slice(2), ['fields', 'part']);
const [command, id, ...extra] = positional;
if (extra.length) usage(USAGE);
await run(async () => {
  switch (command) {
    case 'task':
      print(await task(id), options);
      break;
    case 'comments':
      print(threadMarkdown(await thread(id)), options);
      break;
    case 'ticket':
      print(await ticket(id), options);
      break;
    case 'attachments':
      print(await attachments(id), options);
      break;
    case 'download':
      print(await downloadOne(id), options);
      break;
    default:
      usage(USAGE);
  }
});
