// Checks a ticket flow plan file against rules.md rule 5 (the blocks, their ids and attributes, the links between
// them, the Markdown texts) and prints each problem with its line.
//   bun check-plan.js <plan.html>   exit 0: no problems, 1: problems (printed on stdout)
//   as a PostToolUse hook           reads the hook JSON on stdin; checks only ~/projects/ticket-flow-tickets/<ticket>/plan.html;
//                                   exit 2 with the problems on stderr, so that Claude sees them and fixes them
// No dependencies: a small HTML reader that knows the elements of the plan file.

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const RAW = new Set(["script", "style"]);

// The plan file as a tree: { tag, attrs, children, text (raw text of script and style), line, parent }.
function parse(html) {
  const root = { tag: "#root", attrs: {}, children: [], line: 1, parent: null };
  let cur = root, pos = 0, line = 1, counted = 0;
  const lineAt = (p) => { for (; counted < p; counted++) if (html.charCodeAt(counted) === 10) line++; return line; };
  const token = /<!--[\s\S]*?-->|<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>|[^<]+|</g;
  for (let m; (m = token.exec(html)); ) {
    const at = lineAt(m.index);
    if (m[0].startsWith("<!--")) continue;
    if (m[1]) {
      const tag = m[1].toLowerCase();
      for (let n = cur; n !== root; n = n.parent) if (n.tag === tag) { cur = n.parent; break; }
    } else if (m[2]) {
      const tag = m[2].toLowerCase(), attrs = {};
      for (const a of m[3].matchAll(/([^\s=>\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? "";
      const el = { tag, attrs, children: [], line: at, parent: cur };
      cur.children.push(el);
      if (RAW.has(tag)) {
        const end = html.toLowerCase().indexOf(`</${tag}`, token.lastIndex);
        el.text = html.slice(token.lastIndex, end < 0 ? html.length : end);
        token.lastIndex = end < 0 ? html.length : html.indexOf(">", end) + 1;
      } else if (!VOID.has(tag) && !m[4]) cur = el;
    } else if (m[0] !== "<") cur.children.push({ tag: "#text", text: m[0], parent: cur });
  }
  return root;
}

const elements = (n, out = []) => { for (const c of n.children ?? []) if (c.tag !== "#text") { out.push(c); elements(c, out); } return out; };
const textOf = (n) => n.tag === "#text" ? n.text : (n.children ?? []).map(textOf).join("");
const classes = (el) => (el.attrs.class ?? "").split(/\s+/).filter(Boolean);
const hasClass = (el, c) => classes(el).includes(c);
const up = (el, test) => { for (let n = el.parent; n; n = n.parent) if (n.tag !== "#root" && test(n)) return n; return null; };
const kids = (el, test) => (el.children ?? []).filter((c) => c.tag !== "#text" && test(c));

const TIME = /^\d{4}-\d\d-\d\d(T\d\d:\d\d(:\d\d(\.\d+)?)?Z?)?$/;
const DATE = /^\d{4}-\d\d-\d\d$/;
// A read time (rules.md rule 5.7): UTC with seconds and Z, as the agents print it in their "Read at" line.
const READ = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/;
const OUTCOMES = {
  clickup: ["answer", "in plan", "requirement", "question", "no change needed", "my comment"],
  review: ["answer", "change", "ask reviewer", "requirements", "follow-up", "no change needed", "my comment"],
};
const CONTAINERS = ["gate", "requirements", "explain", "plan", "plan-updates", "decisions", "plan-questions", "dependencies",
  "open-questions", "mr", "threads", "clickup-comments", "clickup-replies", "description", "desc-updated", "desc-read",
  "clickup-read", "source-read", "project-dir", "repo"];

export function check(html) {
  const problems = [];
  const root = parse(html);
  const all = elements(root);
  const say = (el, text) => problems.push({ line: el?.line ?? 1, ref: el?.attrs?.id ?? "", text });
  const byId = new Map();
  for (const el of all) if (el.attrs.id) {
    if (byId.has(el.attrs.id)) say(el, `id ${el.attrs.id} is given twice (also line ${byId.get(el.attrs.id).line}); each ref names one block (rule 5, "Refs")`);
    else byId.set(el.attrs.id, el);
  }
  const container = (id) => byId.get(id);
  const inside = (el, id) => !!up(el, (n) => n.attrs.id === id);
  const isTime = (v) => v === "not given" || TIME.test(v ?? "");
  const isRead = (v) => READ.test(v ?? "");
  const readMsg = "a read time is UTC with seconds and Z, the agent's Read at time (rule 5.7)";

  // The page structure from the template
  for (const id of CONTAINERS) if (!byId.has(id)) say(null, `the container #${id} is missing: the page structure of the template was changed (rule 5.1)`);
  if (!all.some((e) => e.tag === "link" && /plan-view\.css$/.test(e.attrs.href ?? ""))) say(null, "the link to plan-view.css is missing (do not change the <head>)");
  if (!all.some((e) => e.tag === "script" && /plan-view\.js$/.test(e.attrs.src ?? ""))) say(null, "the <script src> of plan-view.js is missing");
  const placeholder = /\{\{[A-Z_]+\}\}/.exec(html);
  if (placeholder) say({ line: html.slice(0, placeholder.index).split("\n").length }, `the placeholder ${placeholder[0]} is not replaced`);
  for (const el of all) if ("data-ref" in el.attrs) say(el, "data-ref is the old format: the ref is the id of the block (rule 5, \"Refs\", item 4)");

  const steps = new Set(all.filter((e) => hasClass(e, "step")).map((e) => e.attrs.id));
  const refsIn = (v) => (v ?? "").split(/[\s,]+/).filter(Boolean);
  const commentIds = new Set(all.filter((e) => hasClass(e, "comment") && e.attrs["data-id"]).map((e) => e.attrs["data-id"]));
  const threadIds = new Set(all.filter((e) => hasClass(e, "thread")).map((e) => e.attrs["data-thread"]));
  const questionRefs = new Set(all.filter((e) => hasClass(e, "reply") && e.attrs["data-kind"] === "question").map((e) => e.attrs.id));
  const need = (el, attr, test, what) => { const v = el.attrs[attr]; if (v === undefined) say(el, `${attr} is missing`); else if (test && !test(v)) say(el, `${attr}="${v}" is not allowed: ${what}`); };
  const oneOf = (list) => [(v) => list.includes(v), `use ${list.map((x) => `"${x}"`).join(", ")}`];

  // Gate
  const gate = container("gate");
  if (gate) {
    need(gate, "data-state", ...oneOf(["open", "complete"]));
    if ("data-pending" in gate.attrs && gate.attrs["data-pending"] !== "clickup") say(gate, `data-pending="${gate.attrs["data-pending"]}" is not allowed: leave it out or use "clickup"`);
  }

  for (const el of all) {
    const id = el.attrs.id ?? "";
    const idIs = (re, what) => { if (!re.test(id)) say(el, `a ${what} has the id "${id}"; it must be its ref, ${re.source.replace(/[\^$\\]/g, "").replace("d+", "<n>")}`); };
    const parentIs = (test, what) => { if (!test(el.parent)) say(el, `a ${classes(el)[0]} block must be directly in ${what}`); };
    if (hasClass(el, "gate-event")) {
      parentIs((p) => p.attrs.id === "gate", "#gate"); idIs(/^G\d+$/, "gate event");
      need(el, "data-state", ...oneOf(["open", "complete"])); need(el, "data-date", isTime, "write YYYY-MM-DDTHH:MM");
    } else if (hasClass(el, "req")) {
      parentIs((p) => p.attrs.id === "requirements", "#requirements"); idIs(/^R\d+$/, "requirement");
      need(el, "data-state", ...oneOf(["clear", "open"])); need(el, "data-source", (v) => v.trim() !== "", "name where it comes from");
    } else if (hasClass(el, "step")) {
      parentIs((p) => p.attrs.id === "plan", "#plan"); idIs(/^S\d+$/, "step");
      need(el, "data-status", ...oneOf(["open", "implemented, not pushed", "pushed"]));
      const h3 = kids(el, (c) => c.tag === "h3")[0];
      if (!h3) say(el, "a step needs an <h3> with its number and title");
      else if (!textOf(h3).trim().startsWith(`${id.slice(1)}.`)) say(el, `the <h3> must start with "${id.slice(1)}."`);
      const p = kids(el, (c) => c.tag === "p")[0];
      if (p && !/^\s*Requirements:/.test(textOf(p))) say(el, "the <p> of a step starts with \"Requirements: <refs>.\"");
      if (!kids(el, (c) => hasClass(c, "impl")).length) say(el, "a step needs its <div class=\"impl\">");
      for (const d of refsIn(el.attrs["data-depends"])) if (!steps.has(d)) say(el, `data-depends names ${d}, which is not a step (rule 16.2)`);
      const sub = kids(el, (c) => hasClass(c, "subtask-text"))[0];
      if (sub && (sub.tag !== "script" || sub.attrs.type !== "text/markdown")) say(el, "the sub-task text must be in <script type=\"text/markdown\" class=\"subtask-text\"> (rule 16.4), not in <" + sub.tag + ">");
    } else if (hasClass(el, "update")) {
      parentIs((p) => p.attrs.id === "plan-updates", "#plan-updates"); idIs(/^U\d+$/, "plan update");
      need(el, "data-date", (v) => DATE.test(v), "write YYYY-MM-DD");
      need(el, "data-step", (v) => v.split(/[\s,]+/).filter(Boolean).every((n) => steps.has(`S${n}`)), "each number must be an existing step");
      need(el, "data-implemented", ...oneOf(["no", "yes", "dropped"]));
      need(el, "data-hold", (v) => v === "no" || questionRefs.has(v), "use \"no\" or the ref of a question reply, for example CR3");
      if (el.attrs["data-comment"] && !commentIds.has(el.attrs["data-comment"])) say(el, `data-comment="${el.attrs["data-comment"]}" names no comment (its data-id)`);
      if (el.attrs["data-thread"] && !threadIds.has(el.attrs["data-thread"])) say(el, `data-thread="${el.attrs["data-thread"]}" names no thread (its data-thread)`);
    } else if (hasClass(el, "decision") || hasClass(el, "pq")) {
      const pq = hasClass(el, "pq");
      parentIs((p) => p.attrs.id === (pq ? "plan-questions" : "decisions"), pq ? "#plan-questions" : "#decisions");
      idIs(pq ? /^Q\d+$/ : /^D\d+$/, pq ? "plan question" : "decision");
      need(el, "data-date", (v) => DATE.test(v), "write YYYY-MM-DD");
    } else if (hasClass(el, "thread")) {
      parentIs((p) => p.attrs.id === "threads", "#threads"); idIs(/^T\d+$/, "thread section");
      need(el, "data-thread"); need(el, "data-discussion");
      if ("data-resolved" in el.attrs && !["yes", "no"].includes(el.attrs["data-resolved"])) say(el, `data-resolved="${el.attrs["data-resolved"]}" is not allowed: "yes", "no", or leave it out`);
      if (!kids(el, (c) => c.tag === "h3").length) say(el, "a thread section needs an <h3> title");
      if ("data-read" in el.attrs && !isRead(el.attrs["data-read"])) say(el, `data-read="${el.attrs["data-read"]}": ${readMsg}`);
      if ("data-resolved" in el.attrs && !("data-read" in el.attrs)) say(el, "a thread with data-resolved needs data-read: when the resolved state was read");
    } else if (hasClass(el, "comment")) {
      const review = inside(el, "threads");
      if (review) { parentIs((p) => hasClass(p, "thread"), "a thread section"); idIs(/^GC\d+$/, "review comment"); }
      else { parentIs((p) => p.attrs.id === "clickup-comments", "#clickup-comments"); idIs(/^CC\d+$/, "ticket comment"); }
      need(el, "data-kind", ...oneOf(["comment", "ticket edit", "dependency change"]));
      if (el.attrs["data-kind"] === "comment") {
        need(el, "data-id"); need(el, "data-url"); need(el, "data-author");
        for (const a of ["data-created", "data-updated"]) need(el, a, isTime, "write YYYY-MM-DDTHH:MM or \"not given\"");
        need(el, "data-read", isRead, readMsg);
      }
      if (review) need(el, "data-head", (v) => /^[0-9a-f]{7,40}$/i.test(v), "the MR head commit SHA");
      const o = el.attrs["data-outcome"], list = OUTCOMES[review ? "review" : "clickup"];
      if (o !== undefined && !list.includes(o)) say(el, `data-outcome="${o}" is not an outcome of rule ${review ? "7.2" : "7.1"}: ${list.join(", ")}`);
    } else if (hasClass(el, "reply")) {
      const review = inside(el, "threads");
      if (review) { parentIs((p) => hasClass(p, "thread") || p.attrs.id === "threads", "a thread section or #threads"); idIs(/^GR\d+$/, "thread reply block"); }
      else { parentIs((p) => p.attrs.id === "clickup-replies", "#clickup-replies"); idIs(/^CR\d+$/, "ticket reply block"); }
      // "combined": only in older plan files; /tf-ask no longer writes it.
      need(el, "data-kind", ...oneOf(review ? ["question", "confirmation"] : ["question", "combined"]));
      need(el, "data-for", (v) => v.trim() !== "", "name the person");
      need(el, "data-posted", ...oneOf(["no", "yes"])); need(el, "data-answered", ...oneOf(["no", "yes", "default"]));
      if (el.attrs["data-answered"] === "default" && (review || el.attrs["data-kind"] !== "question" || el.attrs["data-posted"] !== "yes")) say(el, "data-answered=\"default\" is only on a posted question reply in #clickup-replies (rule 12.8)");
      if ("data-needed" in el.attrs && (el.attrs["data-needed"] !== "no" || el.attrs["data-posted"] === "yes")) say(el, "data-needed is only \"no\", and only on a reply that is not posted");
      const contains = (el.attrs["data-contains"] ?? "").split(/[\s,]+/).filter(Boolean);
      if (el.attrs["data-kind"] === "combined") {
        if (!contains.length) say(el, "a combined reply names its question replies in data-contains");
        for (const r of contains) if (!questionRefs.has(r)) say(el, `data-contains names ${r}, which is not a question reply`);
      } else if (contains.length) say(el, "only a combined reply has data-contains");
      const text = kids(el, (c) => hasClass(c, "reply-text"))[0];
      if (!text) say(el, "a reply block needs its <script type=\"text/markdown\" class=\"reply-text\">");
      else if (text.tag !== "script" || text.attrs.type !== "text/markdown") say(el, "the reply text must be in <script type=\"text/markdown\" class=\"reply-text\"> (rule 5.16), not in <" + text.tag + ">");
    } else if (hasClass(el, "follow-up")) {
      parentIs((p) => p.attrs.id === "follow-ups", "#follow-ups"); idIs(/^F\d+$/, "follow-up");
      need(el, "data-source", (v) => v.trim() !== "", "name the requirement or comment that it comes from");
      if (!kids(el, (c) => c.tag === "h3").length) say(el, "a follow-up needs an <h3> with its title");
      const file = el.attrs["data-file"] ?? "", ticket = el.attrs["data-ticket"] ?? "";
      if (file && !/^follow-ups\/[^/]+\.html$/.test(file)) say(el, `data-file="${file}" is not a file of the follow-ups folder: write follow-ups/<file name> (rule 13.7)`);
      if (ticket && !file.startsWith(`follow-ups/${ticket}-`)) say(el, `data-ticket="${ticket}" needs data-file="follow-ups/${ticket}-<short-name>.html" (rule 13.2)`);
    } else if (hasClass(el, "impl-entry")) {
      if (!hasClass(el.parent, "impl")) say(el, "an implementation details entry must be directly in a <div class=\"impl\">");
      need(el, "data-date", (v) => DATE.test(v), "write YYYY-MM-DD");
    }
  }

  // Sub-task dependencies (rule 16.2): no cycle. A step that depends on itself is a cycle too. Each cycle is reported once.
  const depsOf = new Map(all.filter((e) => hasClass(e, "step")).map((e) => [e.attrs.id, refsIn(e.attrs["data-depends"]).filter((d) => steps.has(d))]));
  const walked = new Set();
  const walk = (s, path) => {
    if (walked.has(s)) return;
    const at = path.indexOf(s);
    if (at >= 0) { say(byId.get(s), `the dependencies form a cycle: ${[...path.slice(at), s].join(" -> ")}; a sub-task cannot wait for itself (rule 16.2)`); return; }
    for (const d of depsOf.get(s)) walk(d, [...path, s]);
    walked.add(s);
  };
  for (const s of depsOf.keys()) walk(s, []);

  // Attachments: optional, because older plan files do not have the container. Each link is a file that an attachments --ticket run saved.
  const attachments = container("attachments");
  if (attachments) for (const a of elements(attachments).filter((e) => e.tag === "a")) {
    if (!/^attachments\/(clickup|gitlab|github)\/[0-9a-f]{8}-[^/]+$/.test(a.attrs.href ?? "")) say(a, `the attachment link "${a.attrs.href ?? ""}" is not a file of the ticket folder: write attachments/<service>/<file name> as the script printed it (rule 5, "Plan file blocks")`);
  }

  // MR description, ticket description and the Markdown texts
  const mr = container("mr");
  if (mr) {
    need(mr, "data-written", ...oneOf(["no", "yes"]));
    for (const c of ["mr-text", "mr-note"]) {
      const t = elements(mr).find((e) => hasClass(e, c));
      if (!t || t.tag !== "script" || t.attrs.type !== "text/markdown") say(mr, `#mr needs its <script type="text/markdown" class="${c}">`);
    }
    // Release steps: optional, only when the changes need steps by hand around the deploy.
    const release = elements(mr).find((e) => hasClass(e, "mr-release"));
    if (release && (release.tag !== "script" || release.attrs.type !== "text/markdown")) say(release, "the release steps must be in <script type=\"text/markdown\" class=\"mr-release\">");
    else if (release && !/^\s*(PRE|POST) RELEASE STEPS\s*$/m.test(release.text ?? "")) say(release, "the release steps start with the line PRE RELEASE STEPS or POST RELEASE STEPS (rule 5, \"MR description\")");
  }
  const desc = container("description");
  if (desc && desc.children.some((c) => c.tag !== "#text" || c.text.trim())) {
    const blocks = kids(desc, () => true);
    if (blocks.length !== 1 || blocks[0].tag !== "script" || blocks[0].attrs.type !== "text/markdown") say(desc, "#description holds one <script type=\"text/markdown\"> with the description as read");
  }
  for (const el of all) if (el.tag === "script" && el.attrs.type === "text/markdown") {
    const esc = /&(lt|gt|amp|quot);/.exec(el.text ?? "");
    if (esc) say(el, `a Markdown text holds the HTML escape ${esc[0]}; write the character itself (rule 5.16)`);
  }
  for (const id of ["desc-updated", "desc-read", "clickup-read", "source-read"]) {
    const t = container(id) && textOf(container(id)).trim();
    if (!t || t === "–") continue;
    if (id === "desc-updated" ? !isTime(t) : !isRead(t)) say(container(id), `#${id} is "${t}": ${id === "desc-updated" ? "write YYYY-MM-DDTHH:MM or \"not given\"" : readMsg}`);
  }
  if (all.some((e) => hasClass(e, "req")) && textOf(container("project-dir") ?? { tag: "#text", text: "–" }).trim() === "–") say(container("project-dir"), "#project-dir is empty: write the absolute path of the project folder (rule 5.18)");

  return problems.sort((a, b) => a.line - b.line);
}

const format = (file, problems) => problems.map((p) => `${file}:${p.line}: ${p.ref ? p.ref + ": " : ""}${p.text}`).join("\n");

if (import.meta.main) {
  const arg = process.argv[2];
  if (arg) {
    const problems = check(await Bun.file(arg).text());
    if (problems.length) { console.log(format(arg, problems)); console.log(`${problems.length} problem(s). Fix them, then run the check again.`); process.exit(1); }
    console.log("plan file OK");
  } else {
    // Hook mode: the tool call as JSON on stdin. Only a plan file of the work folder is checked.
    let input = {};
    try { input = JSON.parse(await Bun.stdin.text()); } catch { process.exit(0); }
    const file = input?.tool_input?.file_path ?? "";
    if (!/\/ticket-flow-tickets\/[^/]+\/plan\.html$/.test(file) || /\/\.claude\//.test(file)) process.exit(0);
    let html;
    try { html = await Bun.file(file).text(); } catch { process.exit(0); }
    const problems = check(html);
    if (problems.length) {
      process.stderr.write(`The plan file has ${problems.length} problem(s) (check-plan.js, rules.md rule 5). Fix them:\n${format(file, problems)}\n`);
      process.exit(2);
    }
  }
}
