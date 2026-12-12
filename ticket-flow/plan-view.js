// The view of a ticket flow plan file (plan-template.html loads it). Shared by all plan files: a change
// here changes every plan file. It reads the markup of rules.md rule 5 and never changes the file on disk.
// Builds the view from the markup when the page opens. The file on disk is never changed by viewing it.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const make = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const ITEMS = ".step, .update, .impl-entry, .comment, .reply, .thread, .req, .decision, .pq, .gate-event, .follow-up";
  const itemCount = $$(ITEMS).length;
  const main = $("main");
  $("#view-missing")?.remove();

  // Refs (rules.md rule 5, "Refs"): the short IDs used in chat. The ref of a block is its element id (S4, U24, CR3);
  // the script gives the items of the ticket description theirs (CH1, AC1). data-hold and data-contains name refs.
  const REF = /^(?:CH|AC|CC|CR|GC|GR|S|U|R|D|Q|T|G|F)\d+$/;
  const refOf = el => (el && REF.test(el.id || "") ? el.id : "");
  const byRef = ref => (ref && REF.test(ref) ? document.getElementById(ref) : null);
  const refLabel = el => refOf(el) || el?.id || "";
  const refById = id => id || "";
  const refTag = el => { const r = refOf(el); return r ? `<span class="ref">${esc(r)}</span>` : ""; };

  // Times are reformatted as text only, never converted: a Z value stays UTC, a value without a zone is shown as written.
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const fmt = s => {
    const m = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d)(?::\d\d(?:\.\d+)?)?(Z)?)?$/.exec((s || "").trim());
    return m ? `${+m[3]} ${MON[m[2] - 1]}${m[4] ? ` ${m[4]}:${m[5]}` : ""}${m[6] ? " UTC" : ""}` : (s || "–");
  };
  const time = (s, title) => `<time title="${esc(title || s || "not given")}">${esc(fmt(s))}</time>`;
  const pill = (text, tone = "", title = "") => `<span class="pill ${tone}"${title ? ` title="${esc(title)}"` : ""}>${esc(text)}</span>`;
  const short = (s, n) => { const t = String(s || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n) + "…" : t; };
  const headingText = el => $("h3", el)?.textContent.trim() || el.id;
  const openLink = url => url ? `<a href="${esc(url)}" target="_blank" rel="noopener">open</a>` : "";

  // A step without a status shows "no status" with the open color, so a missing status is not mistaken for progress.
  const stepStatus = el => el.dataset.status || "no status";
  const stepTone = s => s === "pushed" ? "ok" : s === "implemented, not pushed" ? "info" : "warn";
  const updState = u => u.dataset.implemented === "dropped" ? "dropped" : u.dataset.hold && u.dataset.hold !== "no" ? "on hold: " + refById(u.dataset.hold) : u.dataset.implemented === "yes" ? "implemented" : "not implemented";
  const updTone = s => s === "implemented" ? "ok" : s === "dropped" ? "dropped" : s.startsWith("on hold") ? "stop" : "warn";
  const updOpen = u => { const s = updState(u); return s !== "implemented" && s !== "dropped"; };
  const updDate = u => u.dataset.date || "";
  const updShort = u => u.id;
  const stepsOf = u => (u.dataset.step || "").split(/[\s,]+/).filter(Boolean);
  // Outcome meanings from rules.md rule 7: 7.1 for ClickUp comments (loop 1), 7.2 for review comments (loop 2).
  const OUTCOME = {
    "answer": "The comment answers one of my question replies", "in plan": "The requirements and the plan cover the comment",
    "requirement": "The comment adds or changes a requirement", "question": "The comment caused a question reply",
    "no change needed": "No action", "my comment": "My own comment",
    "change": "A change that the requirements allow: a plan update", "ask reviewer": "Not clear, or an open choice: a question on the thread",
    "requirements": "Disagrees with the requirements: opens the gate",
    "follow-up": "An improvement the ticket does not need: a follow-up ticket"
  };
  const outcomeTone = o => o === "question" || o === "ask reviewer" || o === "requirements" ? "warn" : o === "requirement" || o === "change" || o === "follow-up" ? "info" : "";

  function copyButton(source) {
    const btn = make("button", "copy"); btn.type = "button"; btn.textContent = "Copy";
    // Only the reply text is copied; without it there is nothing safe to paste.
    if (!source) { btn.disabled = true; btn.textContent = "No reply-text"; return btn; }
    btn.addEventListener("click", () => {
      const done = () => { btn.textContent = "Copied"; setTimeout(() => btn.textContent = "Copy", 1400); };
      const fallback = () => { const r = document.createRange(); r.selectNodeContents(source); const s = getSelection(); s.removeAllRanges(); s.addRange(r); btn.textContent = "Selected, press Ctrl+C"; };
      navigator.clipboard ? navigator.clipboard.writeText(source.textContent).then(done, fallback) : fallback();
    });
    return btn;
  }

  // Done items: one closed fold at the end of their container, so the open items come first. Each group is the
  // elements of one item (a ClickUp comment with its threaded replies is one group). A link to an item opens its fold (go()).
  const foldDone = (container, groups, label) => {
    const done = groups.filter(g => g.done);
    if (!container || !done.length) return;
    const fold = make("details", "fold done", `<summary class="label">${esc(label)} (${done.length})</summary>`);
    const body = make("div", "done-body");
    done.forEach(g => body.append(...g.els));
    fold.append(body);
    container.append(fold);
  };
  // A long Markdown text (a reply, the MR text) shows its start; a click shows all of it. The Copy button still copies all.
  const SHORT_TEXT = 140;
  const shortText = el => {
    const text = el?.textContent.trim() || "";
    if (text.length <= SHORT_TEXT) return;
    const fold = make("details", "fold text", `<summary><span class="start">${esc(short(text, SHORT_TEXT))}</span><span class="less">Show less</span></summary>`);
    el.before(fold); fold.append(el);
  };

  // Ticket description: rendered from Markdown when it is stored as plain text or a single <pre>.
  // Change numbers come from the source; criteria are numbered by position in the list, struck ones included.
  const changes = {}, criteria = {};
  const descRead = $("#desc-read")?.textContent.trim() || "";
  (() => {
    const desc = $("#description");
    if (!desc) return;
    // The description is raw Markdown in one <script type="text/markdown"> (an older file may hold a <pre>).
    const holder = desc.children.length === 0 ? desc : desc.children.length === 1 && ["SCRIPT", "PRE"].includes(desc.firstElementChild.tagName) ? desc.firstElementChild : null;
    const src = holder?.textContent.trim();
    if (!src) return;
    const inline = t => t.split(/(`[^`]*`)/).map((part, i) => i % 2 ? `<code>${esc(part.slice(1, -1))}</code>` : esc(part)
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")).join("").replace(/~~([\s\S]*?)~~/g, "<del>$1</del>");
    const plain = t => t.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/~~|\*\*|`/g, "").trim();
    const marker = (m) => (m[2] ? m[2] + ". " : "– ") + (m[3] != null ? (m[3] === " " ? "☐ " : "☑ ") : "");
    let html = "", section = "", list = false, item = false, para = [], critN = 0;
    const flush = () => { if (para.length) html += `<p>${para.map(inline).join("<br>")}</p>`; para = []; };
    const closeItem = () => { if (item) html += "</div></li>"; item = false; };
    const closeList = () => { closeItem(); if (list) html += "</ol>"; list = false; };
    for (const line of src.replace(/\r/g, "").split("\n")) {
      const h = /^#{1,6}\s+(.*)$/.exec(line);
      // Only a top-level heading (# or ##) starts a new section, so criteria under a sub-heading keep their numbering.
      if (h) { flush(); closeList(); if (/^#{1,2}\s/.test(line)) section = h[1].trim().toLowerCase(); html += `<h3>${inline(h[1])}</h3>`; continue; }
      const m = /^(\s*)(?:(\d+)\.|[-*])\s+(?:\[([ xX])\]\s*)?(.*)$/.exec(line);
      if (m && !m[1]) {
        flush(); closeItem(); if (!list) { html += '<ol class="items">'; list = true; }
        const text = m[4], struck = /^~~[\s\S]*~~$/.test(text.trim());
        let n = m[2] || "", id = "";
        if (section.startsWith("change") && n) { id = "CH" + n; changes[n] = (struck ? "(struck) " : "") + plain(text); }
        else if (section.startsWith("acceptance")) { n = String(++critN); id = "AC" + n; criteria[n] = (struck ? "(struck) " : "") + plain(text); }
        const box = m[3] != null ? `<span class="check">${m[3] === " " ? "☐" : "☑"}</span> ` : "";
        const shown = id || n || "•";
        html += `<li${id ? ` id="${id}"` : ""}${struck ? ' class="struck"' : ""}><span class="n">${esc(shown)}</span><div>${box}${inline(text)}`;
        item = true; continue;
      }
      if (item && (m || /^\s+\S/.test(line))) { html += `<div class="sub">${m ? esc(marker(m)) + inline(m[4]) : inline(line.trim())}</div>`; continue; }
      if (!line.trim()) { flush(); continue; }
      closeList(); para.push(line);
    }
    flush(); closeList();
    const det = desc.closest("details");
    (det || desc).before(make("p", "label", `Description as read ${esc(fmt(descRead))}`), make("div", "desc", html));
    if (det) $("summary", det).textContent = "Description source text";
  })();

  // Review threads: one section per thread of the MR. Rounds come from the distinct head commits, oldest first.
  const threads = $$("#threads > .thread");
  const threadById = new Map(threads.map(th => [th.dataset.thread, th]));
  // A head commit can be stored short or in full, so two values match by prefix.
  const sameHead = (a, b) => !!a && !!b && (a.startsWith(b) || b.startsWith(a));
  const pushes = [];
  $$("#threads .comment").forEach(c => {
    const h = c.dataset.head;
    if (!h) return;
    let p = pushes.find(x => sameHead(x.head, h));
    const created = c.dataset.created || "";
    if (!p) pushes.push(p = { head: h, first: created, count: 0 });
    if (created && (!p.first || created < p.first)) p.first = created;
    p.count++;
  });
  pushes.sort((a, b) => a.first < b.first ? -1 : a.first > b.first ? 1 : 0);
  const newestHead = pushes.length ? pushes[pushes.length - 1].head : "";
  const roundNo = h => { const i = pushes.findIndex(p => sameHead(p.head, h)); return i < 0 ? "" : String(i + 1); };
  const headCode = h => `<code title="${esc(h)}">${esc(h.slice(0, 8))}</code>`;

  // Reply blocks: what still needs me. A question inside a combined reply is posted with that reply, never on its own.
  const replies = $$(".reply");
  const combinedOf = new Map();
  replies.forEach(r => (r.dataset.contains || "").split(/[\s,]+/).filter(Boolean).forEach(id => combinedOf.set(id, r.id)));
  // A reply in a resolved thread that was never posted is not needed any more (rules.md rule 5.14). A thread without
  // data-resolved (state not known, or not resolvable) counts as open.
  const inResolved = r => !!r.closest('.thread[data-resolved="yes"]');
  // data-needed="no": I decided that the reply is not needed any more (for example an answer came from somewhere else).
  const notNeeded = r => r.dataset.needed === "no" && r.dataset.posted !== "yes";
  const needsMe = r => r.dataset.posted !== "yes" && r.dataset.answered !== "yes" && !combinedOf.has(r.id) && !inResolved(r) && !notNeeded(r);

  // Comments: one meta line. Every recorded field stays readable, the raw times in the tooltips.
  $$(".comment").forEach(c => {
    const d = c.dataset;
    // My own comment holds the same text as its reply block; show the text once, behind a fold.
    if (d.outcome === "my comment") {
      const text = c.textContent.trim();
      const twin = replies.find(r => $(".reply-text", r)?.textContent.trim() === text);
      if (twin) {
        const fold = make("details", "fold", `<summary>Same text as my reply <a href="#${esc(twin.id)}">${esc(refLabel(twin))}</a></summary>`);
        fold.append(...c.childNodes);
        c.append(fold);
      }
    }
    const edited = d.updated && d.updated !== "not given" && d.updated !== d.created;
    const where = d.file ? `<code>${esc(d.file + (d.line ? ":" + d.line : ""))}</code>` : "";
    c.prepend(make("div", "meta",
      `${refTag(c)}<span class="who">${esc(d.author || "unknown")}</span>${time(d.created, `created ${d.created || "not given"} · updated ${d.updated || "not given"}`)}` +
      `${edited ? `<span>edited ${time(d.updated)}</span>` : ""}${d.kind && d.kind !== "comment" ? pill(d.kind) : ""}${where}` +
      `${pill(d.outcome || "no outcome", outcomeTone(d.outcome), OUTCOME[d.outcome] || "")}` +
      `<span class="aside">${d.head ? `<span>round ${esc(roundNo(d.head))} · head ${headCode(d.head)}</span>` : ""}<span>read ${time(d.read)}</span>${openLink(d.url)}</span>`));
  });

  replies.forEach(r => {
    const d = r.dataset;
    const bar = make("div", "meta",
      `<span class="who ref" title="${esc(r.id)}">${esc(refLabel(r))}</span>${pill(`${d.kind || "reply"} for ${d.for || "–"}`)}` +
      `${d.posted === "yes" ? pill("posted", "ok") : notNeeded(r) ? pill("not needed") : inResolved(r) ? pill("not posted, thread resolved") : pill("not yet posted", "warn")}` +
      `${d.kind === "question" ? (d.answered === "default" ? pill("default answer used", "info") : pill(d.answered === "yes" ? "answered" : "open question", d.answered === "yes" ? "ok" : "warn")) : ""}` +
      `${d.contains ? `<span>contains ${esc(d.contains.split(/[\s,]+/).filter(Boolean).map(refById).join(", "))}</span>` : ""}<span class="aside">${openLink(d.url)}</span>`);
    $(".aside", bar).append(copyButton($(".reply-text", r)));
    r.prepend(bar);
    shortText($(".reply-text", r));
  });

  // Plan updates: a meta line with links to the step, the thread and the comment, grouped by date.
  const updates = $$("#plan-updates .update");
  const commentLink = id => {
    const c = id ? document.querySelector(`.comment[data-id="${CSS.escape(id)}"]`) : null;
    const raw = `${c?.closest("#clickup-comments") ? "ClickUp comment" : "review comment"} ${id}`;
    return c ? `<a href="#${esc(c.id)}" title="${esc(raw)}">${esc(refOf(c) || raw)}</a>` : id ? `<span>comment ${esc(id)}</span>` : "";
  };
  foldDone($("#plan-updates"), updates.map(u => ({ els: [u], done: !updOpen(u) })), "Implemented or dropped plan updates");
  let lastDate = "", lastParent = null;
  updates.forEach(u => {
    const d = u.dataset, st = updState(u);
    const date = updDate(u);
    // The dividers start again in the fold of done updates.
    if (u.parentElement !== lastParent) { lastParent = u.parentElement; lastDate = ""; }
    if (date !== lastDate) { u.before(make("h3", "divider", esc(fmt(date)))); lastDate = date; }
    const steps = stepsOf(u).map(n => byRef("S" + n) ? `<a href="#S${esc(n)}">S${esc(n)}</a>` : `S${esc(n)}`).join(", ");
    const th = d.thread && threadById.get(d.thread);
    const thread = d.thread ? (th ? `<a href="#${esc(th.id)}" title="${esc(`thread ${d.thread}: ${headingText(th)}`)}">${esc(refOf(th) || "thread " + d.thread)}</a>` : `thread ${esc(d.thread)}`) : "";
    u.prepend(make("div", "meta",
      `<span class="who ref" title="${esc(u.id)}">${esc(updShort(u))}</span>${pill(st, updTone(st))}<span>${steps || "step –"}</span>${thread ? `<span>${thread}</span>` : ""}${commentLink(d.comment)}` +
      `<span class="aside"><span class="mono">${esc(u.id)}</span></span>`));
    const impl = $(":scope > .impl", u);
    if (impl && impl.children.length) {
      const fold = make("details", "fold", `<summary class="label">Implementation details (${impl.children.length})</summary>`);
      impl.before(fold); fold.append(impl);
    }
  });

  // Steps: a card each, with chips for the numbers the step names and its plan updates listed inline.
  const steps = $$("#plan .step");
  const chipLink = (kind, n, title) => {
    const shown = (kind === "change" ? "CH" : "AC") + n;
    return byRef(shown)
      ? `<a class="chip" href="#${esc(shown)}" title="${esc(`${title || ""}${descRead ? ` (description as read ${fmt(descRead)})` : ""}`)}">${esc(shown)}</a>`
      : `<span class="chip">${esc(shown)}</span>`;
  };
  // Requirement and decision chips link to their blocks when the plan file has them.
  const refChip = ref => { const el = byRef(ref); return el ? `<a class="chip" href="#${esc(el.id)}" title="${esc(short(el.textContent, 160))}">${esc(ref)}</a>` : `<span class="chip">${esc(ref)}</span>`; };
  steps.forEach(st => {
    const num = st.id.replace(/^S/, ""), status = stepStatus(st);
    const p = $(":scope > p", st), text = p?.textContent || "";
    const nums = label => { const m = new RegExp(label + ":\\s*([\\w-]+(?:\\s*,\\s*[\\w-]+)*)").exec(text); return m ? m[1].split(/\s*,\s*/) : []; };
    const group = (label, items) => items.length ? `<span class="label">${label}</span>${items.join("")}` : "";
    const chips = group("Changes", nums("Changes").map(n => chipLink("change", n, changes[n]))) +
      group("Criteria", nums("Acceptance criteria").map(n => chipLink("criterion", n, criteria[n]))) +
      group("Requirements", nums("Requirements").map(refChip)) +
      group("Decisions", nums("Decisions").map(refChip)) +
      group("Depends on", (st.dataset.depends || "").split(/[\s,]+/).filter(Boolean).map(d => byRef(d) ? `<a class="chip" href="#${esc(d)}" title="${esc(headingText(byRef(d)))}">${esc(d)}</a>` : `<span class="chip">${esc(d)}</span>`));
    const ups = updates.filter(u => stepsOf(u).includes(num));
    const pending = ups.filter(updOpen).length;
    const card = make("details", "card");
    card.open = status !== "pushed" || pending > 0;
    const sum = make("summary", "card-sum");
    sum.insertAdjacentHTML("beforeend", refTag(st));
    sum.append($(":scope > h3", st) || make("h3", "", esc(st.id)));
    sum.insertAdjacentHTML("beforeend", pill(status, stepTone(status)) +
      (ups.length ? pill(`${ups.length} plan update${ups.length > 1 ? "s" : ""}${pending ? `, ${pending} open` : ""}`, pending ? "warn" : "") : "") +
      (chips ? `<span class="chips">${chips}</span>` : ""));
    const body = make("div", "card-body");
    body.append(...st.childNodes);
    card.append(sum, body);
    st.append(card);
    if (p) p.before(make("p", "label", "Plan"));
    if (ups.length) {
      const list = make("ul", "uplist", ups.map(u => `<li><a class="ref" href="#${esc(u.id)}" title="${esc(u.id)}">${esc(updShort(u))}</a>${pill(updState(u), updTone(updState(u)))}<span>${time(updDate(u))}</span><span>${esc(short($(":scope > p", u)?.textContent, 170))}</span></li>`).join(""));
      const label = make("p", "label", "Changed by plan updates");
      p ? p.after(label, list) : body.prepend(label, list);
    }
    const tests = $(":scope > ul.tests", body);
    if (tests) tests.before(make("p", "label", "Tests"));
    const impl = $(":scope > .impl", body);
    if (impl && impl.children.length) impl.before(make("p", "label", "Implementation details"));
    // Sub-task text (rules.md rule 16): the description that the person who builds the sub-task gets.
    const sub = $(":scope > .subtask-text", body);
    if (sub) { const label = make("p", "label", "Sub-task text "); label.append(copyButton(sub)); sub.before(label); shortText(sub); }
  });

  // Review threads: a card inside each thread section, like the step cards. A divider marks where the round changes.
  const review = $("#threads")?.closest(".box");
  if (review) {
    review.id = "sec-review";
    $("h2", review)?.insertAdjacentHTML("beforeend", `<span class="count">${threads.length} threads · ${pushes.length} round${pushes.length === 1 ? "" : "s"}</span>`);
    if (pushes.length) $("#threads").before(make("ul", "rounds", pushes.map((p, i) =>
      `<li><b>Round ${i + 1}</b> · head ${headCode(p.head)} · first comment ${time(p.first)} · ${p.count} comment${p.count === 1 ? "" : "s"}</li>`).join("")));
  }
  threads.forEach(th => {
    const comments = $$(".comment", th);
    const last = comments[comments.length - 1];
    const file = comments.find(c => c.dataset.file);
    const needs = $$(".reply", th).filter(needsMe).length;
    const rounds = [...new Set(comments.map(c => roundNo(c.dataset.head)).filter(Boolean))];
    const resolved = th.dataset.resolved === "yes";
    const card = make("details", "card");
    card.open = (!resolved && comments.some(c => sameHead(c.dataset.head, newestHead))) || needs > 0 || comments.some(c => !c.dataset.outcome);
    const sum = make("summary", "card-sum");
    sum.insertAdjacentHTML("beforeend", `<span class="tnum ref" title="Thread ID ${esc(th.dataset.thread || "")}: the ID of its first comment">${esc(refOf(th) || th.dataset.thread || "")}</span>`);
    sum.append($(":scope > h3", th) || make("h3", "", esc(th.id)));
    sum.insertAdjacentHTML("beforeend",
      (resolved ? pill("resolved", "ok") : th.dataset.resolved === "no" ? pill("open") : "") +
      rounds.map(n => pill("Round " + n)).join("") +
      (last ? pill(last.dataset.outcome || "no outcome", outcomeTone(last.dataset.outcome), `Latest comment: ${OUTCOME[last.dataset.outcome] || last.dataset.outcome || "no outcome"}`) : "") +
      (needs ? pill(`${needs} needs me`, "warn") : "") +
      (file ? `<span class="chips"><code class="chip">${esc(file.dataset.file + (file.dataset.line ? ":" + file.dataset.line : ""))}</code></span>` : ""));
    const body = make("div", "card-body");
    body.append(...th.childNodes);
    let round = null;
    $$(":scope > .comment", body).forEach(c => {
      const n = roundNo(c.dataset.head);
      if (n && n !== round) c.before(make("div", "round-head", `<b>Round ${esc(n)}</b> · head ${headCode(pushes[n - 1].head)}`));
      if (n) round = n;
    });
    card.append(sum, body);
    th.append(card);
  });

  // Gate (rules.md rule 12): a banner with the state; the events below it, newest last.
  const gate = $("#gate");
  const gateDone = gate?.dataset.state === "complete";
  const gateEvents = gate ? $$(".gate-event", gate) : [];
  const lastEvent = gateEvents[gateEvents.length - 1];
  const lastReason = lastEvent?.textContent.trim() || "";
  gateEvents.forEach(e => e.prepend(make("div", "meta", `${refTag(e)}${pill(e.dataset.state || "–", e.dataset.state === "complete" ? "ok" : "warn")}${time(e.dataset.date)}`)));
  const pending = gate?.dataset.pending === "clickup";
  // Loop 1 completed with the "My preference" answers of posted questions that have no answer yet (rules.md rule 12.8).
  const defaults = $$('#clickup-replies .reply[data-answered="default"]');
  const gateBanner = () => make("div", "gate-banner" + (gateDone && !pending ? " ok" : ""),
    gateDone && pending ? `Requirements complete, but loop 2 is paused. <span>New ClickUp changes wait for <code>/tf-read-answers</code>.</span>`
    : gateDone && defaults.length ? `Completed with default assumptions. Loop 2 may run.${lastEvent ? ` <span>Confirmed ${esc(fmt(lastEvent.dataset.date))}.</span>` : ""} <span>${defaults.length} posted question${defaults.length === 1 ? " uses its" : "s use their"} default answer until answered: ${esc(defaults.map(r => r.id).join(", "))}.</span>`
    : gateDone ? `Requirements complete. Loop 2 may run.${lastEvent ? ` <span>Confirmed ${esc(fmt(lastEvent.dataset.date))}.</span>` : ""}`
      : `Requirements gate open. Loop 2 waits.${lastReason ? ` <span>${esc(short(lastReason, 160))}</span>` : ""}${gate?.dataset.resume ? ` <span>Then: <code>${esc(gate.dataset.resume)}</code></span>` : ""}`);
  if (gate) gate.prepend(gateBanner());
  foldDone(gate, gateEvents.map((e, i) => ({ els: [e], done: i < gateEvents.length - 1 })), "Earlier gate events");
  const reqs = $$("#requirements > .req");
  const openReqs = reqs.filter(r => r.dataset.state === "open");

  // ClickUp: threaded replies under the comment they answer, found from the link (?comment=PARENT&threadedComment=ID).
  const cu = $("#clickup-comments");
  if (cu) {
    const top = $$(":scope > .comment", cu);
    const byId = new Map(top.map(c => [c.dataset.id, c]));
    const kids = new Map();
    const params = url => { try { return new URL(url).searchParams; } catch { return new URLSearchParams(); } };
    top.forEach(c => {
      const q = params(c.dataset.url || "");
      const parent = q.get("threadedComment") === c.dataset.id ? byId.get(q.get("comment")) : null;
      if (!parent || parent === c) return;
      if (!kids.has(parent)) { const box = make("div", "cu-replies"); parent.after(box); kids.set(parent, box); }
      kids.get(parent).append(c);
    });
    const groups = $$(":scope > .comment", cu).map(c => {
      const box = c.nextElementSibling?.classList.contains("cu-replies") ? c.nextElementSibling : null;
      return { els: box ? [c, box] : [c], done: [c, ...(box ? $$(".comment", box) : [])].every(x => x.dataset.outcome) };
    });
    foldDone(cu, groups, "Comments with an outcome");
  }

  // Dependencies: tables scroll on their own; unknown values are muted.
  $$("#dependencies table").forEach(t => { const w = make("div", "scroll"); t.before(w); w.append(t); });
  $$("#dependencies td").forEach(td => { if (/^(not given|none)\b/i.test(td.textContent.trim())) td.classList.add("na"); });

  // Needs me: the gate, replies to post, open questions, steps and plan updates that are not done.
  const whereOf = r => {
    const th = r.closest(".thread");
    if (th) return `${refOf(th) || "thread " + (th.dataset.thread || "")} · ${headingText(th)}`;
    return r.closest("#clickup-replies") ? "ClickUp" : r.closest("#threads") ? "new thread on the MR" : "";
  };
  const row = (r, extra = "") => {
    const li = make("li", "", `<a class="ref" href="#${esc(r.id)}" title="${esc(r.id)}">${esc(refLabel(r))}</a>${pill(`${r.dataset.kind} for ${r.dataset.for || "–"}`)}${extra}<span class="where">${esc(whereOf(r))}</span>`);
    if (needsMe(r)) li.append(copyButton($(".reply-text", r)));
    li.append(make("span", "preview", esc(short($(".reply-text", r)?.textContent || "(no reply-text)", 130))));
    return li;
  };
  const questionState = r => r.dataset.answered === "default" ? pill("posted, default answer used", "info")
    : r.dataset.posted === "yes" ? (inResolved(r) ? pill("posted, thread resolved without an answer") : pill("posted, waiting", "info"))
    : notNeeded(r) ? pill("not needed")
    : inResolved(r) ? pill("not needed, thread resolved")
    : combinedOf.has(r.id) ? pill("in " + refById(combinedOf.get(r.id)), "plain") : pill("not yet posted", "warn");
  const listOf = (items, empty) => { const ul = make("ul", "todo"); items.length ? ul.append(...items) : ul.append(make("li", "empty", empty)); return ul; };
  const block = (title, content) => { const d = make("div", "", `<p class="label">${title}</p>`); d.append(content); return d; };

  const overview = make("section", "box", "<h2>Needs me</h2>");
  overview.id = "overview";
  overview.append(gateBanner());
  const tally = (arr, f) => arr.reduce((m, x) => (m[f(x)] = (m[f(x)] || 0) + 1, m), {});
  const counts = o => Object.entries(o).map(([k, v]) => `${v} ${esc(k)}`).join(" · ") || "none";
  const posted = replies.filter(r => r.dataset.posted === "yes").length;
  overview.append(make("div", "stats",
    `<div><span class="label">Requirements</span><span>${reqs.length ? `${reqs.length - openReqs.length} clear · ${openReqs.length} open` : "none yet"}</span></div>` +
    `<div><span class="label">Steps</span><span class="bar">${steps.map(s => `<i class="${stepTone(stepStatus(s))}" title="${esc(headingText(s))}: ${esc(stepStatus(s))}"></i>`).join("")}</span><span>${counts(tally(steps, stepStatus))}</span></div>` +
    `<div><span class="label">Plan updates</span><span>${counts(tally(updates, u => updState(u).startsWith("on hold") ? "on hold" : updState(u)))}</span></div>` +
    `<div><span class="label">Review</span><span>${threads.length} threads, ${pushes.length} round${pushes.length === 1 ? "" : "s"}</span></div>` +
    `<div><span class="label">Replies</span><span>${posted} of ${replies.length} posted</span></div>`));
  // Follow-ups (rules.md rule 13): file not written -> ticket not created -> created.
  const followUps = $$("#follow-ups > .follow-up");
  const fuState = f => f.dataset.ticket ? "created" : f.dataset.file ? "ticket not created" : "file not written";
  const fuTone = s => s === "created" ? "ok" : s === "ticket not created" ? "info" : "warn";
  followUps.forEach(f => {
    const d = f.dataset, st = fuState(f);
    const src = byRef(d.source) ? `<a href="#${esc(d.source)}">${esc(d.source)}</a>` : esc(d.source || "–");
    f.prepend(make("div", "meta", `${refTag(f)}${pill(st, fuTone(st))}${d.ticket ? `<span class="who">${esc(d.ticket)}</span>` : ""}<span>from ${src}</span>` +
      `<span class="aside">${d.file ? `<a href="${esc(d.file)}" target="_blank" rel="noopener">open file</a>` : "<span>run <code>/tf-follow-up</code></span>"}</span>`));
  });
  const needs = make("div", "needs");
  needs.append(block("Replies to post", listOf(replies.filter(r => r.dataset.kind !== "question" && needsMe(r)).map(r => row(r)), "Nothing to post.")));
  // Open questions: every question reply without an answer. Combined replies are not listed.
  const oq = $("#open-questions");
  const open = replies.filter(r => r.dataset.kind === "question" && r.dataset.answered !== "yes");
  if (oq) {
    oq.closest(".box").hidden = true;
    oq.append(listOf(open.map(r => row(r, questionState(r))), "No open questions."));
    needs.append(block(`Open questions (${open.length})`, oq));
  }
  const stepRows = steps.filter(s => stepStatus(s) !== "pushed").map(s => make("li", "", `${refTag(s)}<a href="#${esc(s.id)}">${esc(headingText(s))}</a>${pill(stepStatus(s), stepTone(stepStatus(s)))}`));
  needs.append(block("Steps not pushed", listOf(stepRows, "Every step is pushed.")));
  const updRows = updates.filter(updOpen)
    .map(u => make("li", "", `<a class="ref" href="#${esc(u.id)}" title="${esc(u.id)}">${esc(updShort(u))}</a>${pill(updState(u), updTone(updState(u)))}<span class="where">${esc(stepsOf(u).map(n => "S" + n).join(", ") || "step –")}</span><span class="preview">${esc(short($(":scope > p", u)?.textContent, 130))}</span>`));
  needs.append(block("Plan updates not implemented", listOf(updRows, "Every plan update is implemented or dropped.")));
  if (followUps.length) needs.append(block("Follow-ups to write or create", listOf(followUps.filter(f => fuState(f) !== "created")
    .map(f => make("li", "", `${refTag(f)}<a href="#${esc(f.id)}">${esc(headingText(f))}</a>${pill(fuState(f), fuTone(fuState(f)))}`)), "Every follow-up ticket is created.")));
  overview.append(needs);

  // Header: the sync times at a glance.
  const txt = id => $("#" + id)?.textContent.trim() || "";
  $("main > header").append(make("div", "sync",
    `<span>ClickUp read <b>${time(txt("clickup-read"))}</b></span><span>Source code read <b>${time(txt("source-read"))}</b></span>` +
    `<span>Description updated <b>${time(txt("desc-updated"))}</b>, read <b>${time(txt("desc-read"))}</b></span>`));

  // Page order: what needs me, the plan, the record, then the ticket.
  const named = (id, sid) => { const b = $("#" + id)?.closest(".box"); if (b && !b.id) b.id = sid; return b; };
  const counted = (box, n) => { if (box && n != null) $("h2", box)?.insertAdjacentHTML("beforeend", `<span class="count">${n}</span>`); return box; };
  // Requirements, decisions and plan questions: a meta line with the ref; a box without blocks stays hidden.
  const extras = [["requirements", ".req", "Requirements"], ["decisions", ".decision", "Decisions"], ["plan-questions", ".pq", "Plan questions"]].map(([id, sel, title]) => {
    const items = $$(`#${id} > ${sel}`);
    items.forEach(el => {
      const d = el.dataset;
      el.prepend(make("div", "meta", `${refTag(el)}${d.state ? pill(d.state, d.state === "open" ? "warn" : "ok") : ""}${d.date ? `<span>${time(d.date)}</span>` : ""}${d.source ? `<span>source: ${esc(d.source)}</span>` : ""}`));
    });
    const box = named(id, "sec-" + id);
    if (box) { box.hidden = !items.length; counted(box, items.length ? `${items.length}` : null); }
    return { title, items, box };
  });
  // MR description: hidden until /tf-mr-description writes it; each Copy button copies only its own text (.mr-text, .mr-release, .mr-note).
  const mrBox = named("mr", "sec-mr");
  if (mrBox) {
    mrBox.hidden = $("#mr").dataset.written !== "yes";
    $("#mr .mr-meta")?.append(" ", copyButton($("#mr .mr-text")));
    $("#mr .mr-release-meta")?.append(" ", copyButton($("#mr .mr-release")));
    $("#mr .mr-note-meta")?.append(" ", copyButton($("#mr .mr-note")));
  }
  // Attachments: only in plan files made after the template got the box; hidden when there are no files.
  const files = $$("#attachments a").length;
  const attachBox = counted(named("attachments", "sec-attachments"), files ? `${files}` : null);
  if (attachBox) attachBox.hidden = !files;
  // My ClickUp replies: one Copy button for the question replies to post, joined in their order as one ClickUp comment (/tf-ask).
  const repliesBox = counted(named("clickup-replies", "sec-replies"), `${$$("#clickup-replies .reply").length}`);
  const toPost = $$("#clickup-replies > .reply").filter(r => r.dataset.kind === "question" && needsMe(r));
  if (repliesBox && toPost.length) {
    // shortcut: the text is in a hidden element, so the select fallback of copyButton cannot select it; the clipboard API works on file:// pages.
    const all = make("div", "copy-all"); all.hidden = true;
    all.textContent = toPost.map(r => $(".reply-text", r)?.textContent.trim() ?? "").join("\n");
    repliesBox.append(all);
    $("h2", repliesBox)?.append(" ", copyButton(all));
  }
  foldDone($("#requirements"), extras[0].items.map(r => ({ els: [r], done: r.dataset.state !== "open" })), "Clear requirements");
  foldDone($("#plan-questions"), extras[2].items.map(q => ({ els: [q], done: !!$(".answer", q)?.textContent.trim() })), "Answered plan questions");
  foldDone($("#clickup-replies"), $$("#clickup-replies > .reply").map(r => ({ els: [r],
    done: r.dataset.answered === "yes" || notNeeded(r) || (r.dataset.kind === "combined" && r.dataset.posted === "yes") })), "Answered or not needed");
  shortText($("#mr .mr-text"));
  foldDone($("#follow-ups"), followUps.map(f => ({ els: [f], done: fuState(f) === "created" })), "Created follow-ups");
  const fuBox = counted(named("follow-ups", "sec-follow-ups"), followUps.length ? `${followUps.length}` : null);
  if (fuBox) fuBox.hidden = !followUps.length;
  const view = [
    overview,
    named("gate", "sec-gate"),
    named("explain", "sec-explain"),
    extras[0].box,
    counted(named("plan", "sec-plan"), `${steps.length} steps`),
    counted(named("plan-updates", "sec-updates"), `${updates.length}`),
    ...extras.slice(1).map(x => x.box),
    mrBox,
    review,
    counted(named("clickup-comments", "sec-clickup"), `${$$("#clickup-comments .comment").length}`),
    repliesBox,
    named("dependencies", "sec-deps"),
    fuBox,
    attachBox,
    $("#last-sync")
  ].filter(Boolean);
  $("main > header").after(...view);

  // Links to the refs, plan updates and reply blocks named in running text. Only a token that names an item in this file
  // becomes a link, and refs match case-sensitively, so a word like "Release R4" with no R4 block stays text.
  function linkify(root) {
    const re = /\b(?:CH|AC|CC|CR|GC|GR|S|U|R|D|Q|T|G|F)\d+\b/g;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) if (!walker.currentNode.parentElement.closest("a, code, pre, script, summary, .meta")) nodes.push(walker.currentNode);
    nodes.forEach(n => {
      const t = n.data, frag = document.createDocumentFragment();
      let i = 0, hit = false;
      t.replace(re, (m, off) => {
        // A one-letter ref after an uppercase word is part of a name, like "AWS S3".
        if (/^[SURDQTGF]\d/.test(m) && /\b[A-Z]{2,}\s$/.test(t.slice(0, off))) return m;
        const target = byRef(m);
        if (!target) return m;
        const a = make("a"); a.href = "#" + target.id; a.textContent = m;
        frag.append(t.slice(i, off), a); i = off + m.length; hit = true; return m;
      });
      if (hit) { frag.append(t.slice(i)); n.replaceWith(frag); }
    });
  }
  [$("#gate"), $("#explain"), $("#plan"), $("#plan-updates"), $("#requirements"), $("#decisions"), $("#plan-questions"), $("#follow-ups"), ...$$(".answer")].filter(Boolean).forEach(linkify);

  // Side navigation.
  const nav = $("#side");
  nav.innerHTML =
    `<a href="#overview"><span class="t">Needs me</span></a>` +
    `<h4>Loop 1: requirements</h4><a href="#sec-gate"><i class="dot ${gateDone && !pending ? (defaults.length ? "info" : "ok") : "warn"}"></i><span class="t">Gate: ${gateDone ? (pending ? "complete, paused" : defaults.length ? "completed with default assumptions" : "complete") : "open"}</span></a>` +
    ($("#sec-explain") ? `<a href="#sec-explain"><span class="t">Problem in simple terms</span></a>` : "") +
    (reqs.length ? `<a href="#sec-requirements"><span class="t">Requirements</span><span class="n">${openReqs.length ? `${openReqs.length} open` : reqs.length}</span></a>` : "") +
    `<h4>Plan</h4><a href="#sec-plan"><span class="t">Steps</span><span class="n">${steps.length}</span></a>` +
    steps.map(s => `<a class="sub" href="#${esc(s.id)}"><i class="dot ${stepTone(stepStatus(s))}"></i><span class="t">${esc(refOf(s) + " · " + headingText(s))}</span></a>`).join("") +
    `<a href="#sec-updates"><span class="t">Plan updates</span><span class="n">${updates.length}</span></a>` +
    extras.slice(1).filter(x => x.items.length).map(x => `<a href="#${esc(x.box.id)}"><span class="t">${esc(x.title)}</span><span class="n">${x.items.length}</span></a>`).join("") +
    `<h4>Loop 2: implementation</h4>` + (mrBox && !mrBox.hidden ? `<a href="#sec-mr"><span class="t">MR description</span></a>` : "") +
    `<a href="#sec-review"><span class="t">Review threads</span><span class="n">${threads.length}</span></a>` +
    threads.map(th => {
      const n = $$(".reply", th).filter(needsMe).length;
      // open and the newest item is a comment: no reply written for it yet
      const unanswered = th.dataset.resolved !== "yes" && !!$$(".comment, .reply", th).pop()?.matches(".comment");
      const [tone, tip] = n ? ["warn", "Reply to post"] : unanswered ? ["info", "No reply yet"] : ["", ""];
      return `<a class="sub" href="#${esc(th.id)}"><i class="dot ${tone}" title="${tip}"></i><span class="t">${esc((refOf(th) ? refOf(th) + " · " : "") + headingText(th))}</span></a>`;
    }).join("") +
    `<h4>Ticket</h4><a href="#sec-clickup"><span class="t">ClickUp comments</span></a><a href="#sec-replies"><span class="t">My ClickUp replies</span></a>` +
    `<a href="#sec-deps"><span class="t">Dependencies</span></a>` +
    (followUps.length ? `<a href="#sec-follow-ups"><span class="t">Follow-ups</span><span class="n">${followUps.length}</span></a>` : "") +
    (files ? `<a href="#sec-attachments"><span class="t">Attachments</span><span class="n">${files}</span></a>` : "") +
    `<a href="#last-sync"><span class="t">Description and last sync</span></a>`;

  // Highlight the item in view.
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(entries => entries.forEach(e => {
      if (e.isIntersecting) $$("#side a").forEach(a => a.classList.toggle("here", a.getAttribute("href") === "#" + e.target.id));
    }), { rootMargin: "0px 0px -70% 0px" });
    [...view, ...steps, ...threads].forEach(el => el.id && io.observe(el));
  }

  // Links: #ticket opens the summary; #review opens the review threads; a ref (#GC12, #gc12) opens its item.
  // A target inside a closed card opens it.
  function go() {
    let id = decodeURIComponent(location.hash.slice(1));
    if (id === "ticket") id = "overview";
    if (id === "review") id = "sec-review";
    const target = id && (document.getElementById(id) || byRef(id.toUpperCase()));
    if (!target) return;
    for (let d = target.closest("details"); d; d = d.parentElement.closest("details")) d.open = true;
    const own = $(":scope > details", target);
    if (own) own.open = true;
    target.scrollIntoView();
  }
  addEventListener("hashchange", go);
  document.addEventListener("click", e => {
    const a = e.target.closest('a[href^="#"]');
    if (a && a.getAttribute("href") === location.hash) { e.preventDefault(); go(); }
  });
  go();

  // Self-check: every item is still on the page, none sits inside a hidden element, and no ref is given twice.
  const all = $$(ITEMS);
  const hidden = all.filter(n => { for (let a = n.parentElement; a && a !== document.body; a = a.parentElement) if (a.hidden || getComputedStyle(a).display === "none") return true; return false; });
  const seen = new Set(), dupes = new Set();
  all.filter(e => refOf(e)).forEach(e => (seen.has(e.id) ? dupes : seen).add(e.id));
  if (all.length !== itemCount || hidden.length) {
    main.prepend(make("div", "banner", `View check: ${all.length} of ${itemCount} items found, ${hidden.length} hidden${hidden.length ? " (" + hidden.slice(0, 5).map(n => esc(n.id || n.className)).join(", ") + ")" : ""}. Read the file text for these items.`));
  }
  if (dupes.size) main.prepend(make("div", "banner", `Ref check: given twice: ${esc([...dupes].join(", "))}. Each ref names one item.`));
})();
