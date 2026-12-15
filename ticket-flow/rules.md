# Ticket flow rules

Each `/tf-` command reads this file first. Obey all rules in this file.
Rule 10 (reply rules) controls replies. Write replies in natural English, not in the style of this file.
The steps of the flow and their commands: `{{CLAUDE_HOME}}/ticket-flow/README.md`.

The flow has two loops. **Loop 1 (requirements)** reads the ticket, analyzes it, asks the open questions in
the ticketing system and reads the answers, until the requirements are complete. **Loop 2 (implementation)**
builds the plan, opens the MR and acts on the review comments in the source code system. Loop 2 can start
only when the requirements gate is complete (rule 12). When other people build the ticket, `/tf-subtasks`
runs instead of loop 2: it splits the plan into sub-tasks and writes no code (rule 16).

## 1. Names

| Item | Value |
|---|---|
| Ticketing system | ClickUp. Read it only with the ticket agent: `clickup`. The rows from "Ticket ID" to "Ticket reply link" tell how ClickUp works. All other rules use only the general names: ticket, ticket comment, ticket reply, ticket agent. |
| Ticket ID | The ClickUp task ID, for example `86c1abcd`. Custom task IDs (for example `ABC-123`) are not supported: if I give one, ask me for the task ID. |
| Ticket link | `https://app.clickup.com/t/<ticket>` |
| Ticket comment | A comment on the ticket. |
| Ticket comment link | `<ticket link>?comment=<comment ID>` |
| Ticket reply | A threaded reply to a ticket comment. It is a comment too. |
| Ticket reply link | `<ticket link>?comment=<ID of the comment it replies to>&threadedComment=<reply ID>` |
| Source code system | GitHub or GitLab, as the project file says. Read it only with the source code agent: `github` for GitHub, `gitlab` for GitLab. Give it the repository (project file) in each request. |
| MR | A merge request on GitLab or a pull request on GitHub. |
| Plan reviewer | `plan-reviewer`. It checks a plan against the requirements. |
| Rubber ducky | `rubber-ducky`. It checks the planned changes in the code before they are written. |
| Project file | `.claude/ticket-flow-project-settings.md` in the project root (the folder where the session runs). It holds the values of this project: source code system and repository, branch and commit patterns, how to run the tests, related sources, code rules, MR rules and the work before the MR. Read it after this file. A project file made before the template had a section is read as if that section said none. If it does not exist, `/tf-analyze` makes it. Each other command stops and tells me to run `/tf-analyze`. |
| Project template | `{{CLAUDE_HOME}}/ticket-flow/project-template.md` |
| Related source | A project, a file or a git repository outside the project folder that the "Related sources" section of the project file names. It is input for the analysis only (rule 2.10). |
| Sources cache | `/tmp/ticket-flow-sources/<host>/<repository path>/`, for example `/tmp/ticket-flow-sources/github.com/acme/app2/`: one shallow clone of each related source that has a repository URL. All tickets and projects share it, so a repository is cloned only once. Only rule 15.6 writes it. |
| Work folder | `~/projects/ticket-flow-tickets` in my home folder, outside every repository, so that deleting `.claude`, `git clean` or a new clone of the project does not touch it. A ticket ID is unique, so the ticket folders of all projects share it. |
| Ticket folder | `~/projects/ticket-flow-tickets/<ticket>/`. It holds all files of one ticket. File names in it do not repeat the ticket number. |
| Plan file | `~/projects/ticket-flow-tickets/<ticket>/plan.html` |
| Plan template | `{{CLAUDE_HOME}}/ticket-flow/plan-template.html` |
| Commit folder | `~/projects/ticket-flow-tickets/<ticket>/commits/`: `commit-plan.md` and `commits.sh` (`/tf-commit-plan`). |
| Attachments folder | `~/projects/ticket-flow-tickets/<ticket>/attachments/<service>/`, with `<service>` one of `clickup`, `gitlab` or `github`: a copy of the attachments of the ticket and of its MR (rule 5.21). The scripts of the agents write it. Do not change the files in it. |
| Follow-ups folder | `~/projects/ticket-flow-tickets/<ticket>/follow-ups/`: one HTML file for each follow-up ticket (rule 13). |
| Follow-up template | `{{CLAUDE_HOME}}/ticket-flow/follow-up-template.html` |
| GitLab comment link | `<MR URL>#note_<note ID>` |
| GitHub comment links | A review comment: `<PR URL>#discussion_r<comment ID>`. A conversation comment: `<PR URL>#issuecomment-<comment ID>`. A review: `<PR URL>#pullrequestreview-<review ID>`. |

`<ticket>` is the ticket ID (see "Ticket ID" above).

**Ticket number.** Each command except `/tf-analyze` can run without the ticket number. The first argument is the ticket number, unless it is a step number (1 to 3 digits), a ref (`R`, `CC` or `GC` and a number) or a step status. Then the ticket number is missing and each argument moves up one place: the first argument is the step number, and so on. Without the ticket number, find the ticket of the branch.

**Ticket of the branch.** Find the ticket from the current branch. Stop at the first step that finds one ticket:

1. Run `git branch --show-current`. If it prints nothing (a detached HEAD), there is no ticket: go to step 4.
2. Find the plan files that name the branch as their ticket branch: `grep -lF "Ticket branch <code><branch></code> " ~/projects/ticket-flow-tickets/*/plan.html` (`/tf-branch` writes this line, rule 5). One file: the name of its folder is the ticket.
3. No file: take the part of the branch name at `{ticket}` in the branch name pattern of the project file. It is the ticket only if `~/projects/ticket-flow-tickets/<ticket>/plan.html` exists.
4. No ticket, or more than one: stop and ask me for the ticket number. Tell me the branch and the plan files that you found.

When you found the ticket, tell me the ticket and the branch in the first line of your reply, for example "Ticket 86c1abcd (branch feature/y26/cw48/86c1abcd-orders_without_address)."

The plan reviewer and the Rubber ducky know nothing about this flow. Rule 11 tells what to give them.

## 2. Hard rules

1. Do not run `git commit`. Do not run `git push`. Do not run `git checkout`: it can discard changes in the working tree.
2. Do not change a ticket. Do not post to the ticketing system.
3. Do not change an MR. Do not post to GitHub or GitLab.
4. Use the ticket agent and the source code agent only to read.
5. You can write code and tests. You can change local files. You can create the local ticket branch with `git switch -c <branch> <base branch>`. It stops when changes in the working tree would be lost.
6. Write replies, commit messages and scripts for me. I post them and I run them.
7. If a task needs a forbidden action, stop and ask me.
8. Give these hard rules to each agent that you start.
9. For an intermediate calculation, a text change in many files or any other one-off script, use Bun (`bun -e` or a script file in the scratchpad). Do not use Python. Do not use Perl. Do not use `sed` or `awk` for anything more than a trivial one-line change. This rule applies to the agents that you start too.
10. Do not change a related source (rule 1). Do not write, format, run git in, install into or run a command that changes a related source. Only read it. If a related source must change, tell me. The one exception is the sources cache (rule 1): rule 15.6 clones and updates it. Do not change its files in another way.

## 3. Change scope

1. Keep the impact area as small as possible. Meet every requirement of the ticket.
2. Change as few files as possible.
3. Use existing code when it fits the project.
4. Do not optimize, refactor or clean up code that the ticket does not tell you to change.
5. Be consistent with the existing code, its patterns and the values in the database. When a general best practice disagrees with that consistency, or a reviewer asks for the other way, follow the consistency or the reviewer, not the best practice.
6. Obey the code rules of the project file.

## 4. Words

Use these words with these meanings only.

- **Requirement**: one thing that the ticket asks for, as it stands now. It comes from the change list, the acceptance criteria, a ticket comment or an answer. Each requirement is `clear` or `open` (an open question touches it).
- **Gate**: the requirements gate (rule 12). It is `open` or `complete`.
- **Step**: one numbered part of the plan. Steps have the numbers 1, 2, 3 and so on. A number never changes.
- **Sub-task**: a step that one person can build alone, on its own branch and MR (rule 16). A sub-task **depends on** each sub-task that must be merged before it starts.
- **Status**: the state of a step. The statuses are `open`, `implemented, not pushed` and `pushed`.
- **Plan update**: a dated change to the plan. A plan update has a step number, a reason and a link to the comment that caused it.
- **Active plan update**: a plan update that is not on hold and not dropped.
- **On hold**: the plan update waits for the answer to one question reply. The hold contains the ref of that reply.
- **Dropped**: an answer turned the plan update down. Do not implement, review or reply to a dropped plan update. It counts as complete.
- **Implementation details**: dated entries in a step or plan update. They give the files, the functions, the approach and the tests.
- **Comment**: a ticket comment, a ticket reply or a review comment from a person. A **review comment** is a comment on the MR: a GitLab note, a GitHub review comment, a GitHub review with a text, or a GitHub conversation comment. A **change entry** is a record of a ticket description edit or a dependency change. Comments and change entries have an outcome.
- **Outcome**: the label that tells how a comment or change entry was processed. See rule 7.
- **Thread**: one discussion on the MR. It has one section in the plan file. On GitLab, a discussion. On GitHub, a review comment with its replies, or one conversation comment, or one review with a text. Its **thread ID** is the ID of its first comment when its section is added. A thread ID never changes.
- **Review round**: the review comments between two pushes. A push to the MR ends the round. A review round has one follow-up commit (`/tf-review-commit`). Each review comment records the MR head commit when it was first recorded (`data-head`). The comments with the same head commit belong to one round.
- **Ref**: the short ID of an item in the plan file, for example `S3`, `U24` or `GC12`. Use refs to name items in chat and in the plan file. Rule 5, "Refs", gives the prefixes.
- **Decision**, **plan question**: optional blocks of the plan file. A decision records a choice, its options and the pick. A plan question records a question of the plan with its default and its answer. A plan question is not a question reply: I do not post it.
- **My comments**: comments by my usernames. They are the usernames of the token owners: ask the ticket agent to run `me`, and the source code agent to run `get user --fields login` on GitHub or `get user --fields username` on GitLab. Ask in the same request that reads the comments.
- **Reply block**: a text that I post. Each reply block has a Copy button.
- **Question reply**: a reply block that asks a question. It is an **open question** until its answer is recorded.
- **Confirmation reply**: a reply block on a thread that tells what was done.
- **Test loop**: rule 8. **Code review procedure**: rule 9. **Question review**: rule 11.4. **Gate check**: rule 12.4.

## 5. Plan file

1. Make the plan file from the plan template. Do not write the page structure yourself.
2. Use the block markup under "Plan file blocks" below for each item that you add. Keep the attribute names and values exactly. The script in the plan file reads them to build the page.
3. Do not change the original plan text. Add a plan update for each change. The exceptions always tell the current state: the problem in simple terms (`#explain`), the requirements, the gate, the MR description (`#mr`), and the dependencies and the sub-task text of a step (rule 16).
4. Do not renumber steps. Give a new step the next free number, its own step section and the status `open`.
5. Set the status `implemented, not pushed` only in `/tf-implement`. I set all other statuses.
6. For each comment, record: the comment ID, the link to the comment (rule 1) in `data-url`, the author, the created time, the last-updated time, the time that you read it and the outcome. A ticket reply is a comment too. Use its link form from rule 1.
7. **Read times.** Each read records when it happened, so that the next read knows what is new and what changed.
   - The read time is the `Read at` line of the agent's output (UTC, with seconds and `Z`, for example `2026-12-02T09:15:42Z`). If the output has none, take the UTC time right before the read (`date -u +%Y-%m-%dT%H:%M:%SZ`).
   - Record it in each place that the read covers: the ticket description in `#desc-read`, the ticket comments in `#clickup-read`, the MR (its state, head commit and review comments) in `#source-read`, each comment in its `data-read`, each thread section in its `data-read` (with its resolved state), and each dependency in the "Read" column of `#dependencies`.
   - Before you overwrite a read time, keep its previous value: the comparison below uses it. Overwrite it only when the read is recorded in the plan file.
   - **New since the previous read:** a comment whose ID is not in the plan file, or whose created time is later than the previous read time of its source.
   - **Changed since the previous read:** a comment or the ticket description whose last-updated time is later than the recorded last-updated time; a value without a last-updated time (the MR state, the head commit, the resolved state of a thread, the status of a dependency) that differs from the recorded value.
   - The ID and the recorded last-updated times come from the system that was read, so a wrong local clock does not hide a change. Compare all times as UTC; a time without `Z` from an older read counts as UTC.
   - Tell me what is new and what changed, with the previous read time that you compared against.
8. An edit does not change the idea of a comment. For an edit, update the text and the last-updated time in place. Keep the outcome. Do not move it.
9. My comments are reply blocks that I posted. Find the saved reply block. Mark it `posted`. Record the link to my comment (rule 1) in `data-url` of the reply block. Do not give my comments an outcome. If my posted review comment is the first comment of a thread that has no section, move its reply block into a new thread section at the end of `#threads`. The ID of my comment is the thread ID.
10. When a fetch is complete, update only the parts of Last sync that you fetched.
11. Ignore system notes and events of the source code system, for example "added 2 commits" or "resolved this thread".
12. Only `/tf-review-read` decides that a new review round started. When it records a new review comment that is not mine, a new round started if the MR head commit is not the `data-head` of any review comment in the plan file. Compare by prefix, because an existing value can be a short commit SHA.
13. Each thread has one section in `#threads`. Find the section of a comment by its thread in `data-discussion` (GitLab: the discussion ID; GitHub: the ID of the first comment of the thread). Compare by prefix, because an existing value can be shortened. If the thread has no section, add one at the end of `#threads`. On each read, write the resolved state of the thread in `data-resolved` of its section: GitLab gives it for each discussion, the GitHub agent for each review comment thread (`resolved: yes`, `no` or `not known`). Leave `data-resolved` out when the state is not known, or the thread is not resolvable (a GitHub conversation comment or review).
14. Record new review comments in the order of their created time. In a thread section, keep the comments and reply blocks in the order that you record them. Put a new reply block right below the comment that it answers if nothing was recorded after that comment. Otherwise put it at the end of the section. `data-comment` links it to the comment in both cases. A reply block that starts a new thread goes at the end of `#threads`, outside any section, until it is posted (rule 5.9). A reply block in a resolved thread that is not posted is not needed. Do not post it. If a plan update is on hold for such a question reply, tell me. I decide about the hold.
15. Give each new block its ref (see "Refs"). In the plan file and in chat, name an item by its ref.
16. Save each text that I paste into another system (the ticketing system, GitHub, GitLab, Slack) in the ticket folder as raw Markdown, in a block with a Copy button: a reply in a reply block of the plan file, the MR description in `#mr` of the plan file, a follow-up ticket in its file in the follow-ups folder, a sub-task text in its step (rule 16). Showing it only in chat is not enough. Write it as the Markdown source, not as rendered HTML: write `- item`, `**bold**` and `` `code` `` as characters, not `<ul>`, `<b>` or `<code>`. Each such text is in a `<script type="text/markdown">` block: write it exactly as it is pasted, with `<`, `>` and `&` as they are and no HTML escapes such as `&lt;`. The one thing it must not contain is the characters `</script`; if a text needs them, tell me. Use only the Markdown that the target shows: GitHub and GitLab show their Markdown (on GitLab, paste into the source editor). Slack shows no headings, no tables, no `**bold**` and no `[text](url)` links: use `*bold*`, plain URLs and `-` lists there.
17. Text that is copied to another system or to other people must not mention internal ticket flow IDs. This covers each reply, each commit message, the MR description, each follow-up ticket, each sub-task text, each Slack text and each summary that I forward. Internal ticket flow IDs are: refs (`S3`, `U24`, `GC12`), which are also the element ids of the plan file, thread IDs, holds and the names of the plan file blocks. Name the thing itself instead: the file, the function, the comment or the ticket. The ticket number and the links to the ticketing system and MR comments are not internal IDs.
18. The plan file is outside the repository, so it records which project it belongs to: the absolute path of the project folder in `#project-dir` and the repository (project file) in `#repo`. `/tf-analyze` writes them. Each other command checks that the session runs in that project folder before it reads or changes code or runs git. If not, it stops and tells me the folder.
19. After each change of the plan file, run `bun {{CLAUDE_HOME}}/ticket-flow/check-plan.js <plan file>`. It checks the blocks of this rule: the containers, the ids and refs, the attributes and their values, the links between blocks (holds, steps, comments, threads), the attachment links and the Markdown texts. Fix each problem that it reports and run it again, until it reports "plan file OK". A hook runs it after each Edit and Write of a plan file and shows you the problems; after a change with any other tool (for example a Bun script), run it yourself.
20. The plan file holds only content. Its style and its view script are `plan-view.css` and `plan-view.js` in the ticket folder, next to the plan file, which links them by these relative names. `/tf-analyze` copies them from `{{CLAUDE_HOME}}/ticket-flow/` when it makes the plan file, so that the ticket folder is self-contained. Do not copy them into the plan file, do not change them, and do not read them: they do not hold ticket data.
21. **Attachments.** The attachments of the ticket are part of the read: the analysis uses them as it uses the ticket description and the comments. Only `/tf-analyze` and `/tf-read-answers` download and read them, into the attachments folder (rule 1). Do these steps:
    - If the plan file has no `#attachments` (it was made before the template had it), skip these steps. Do not add the container.
    - Use the ticket agent. Ask it to run `attachments <ticket> --ticket <ticket>`.
    - If the ticket branch has an MR, use the source code agent. Ask it to run `attachments <repository> <MR number> --ticket <ticket>`.
    - Ask for these runs also when a read says `Attachments: 0`. Each run replaces the folder of its service with the current files, so a removed attachment is removed from the folder too. A failed run keeps the files of the last run: tell me the error, and keep the rows of that service in `#attachments`.
    - Write `#attachments` again from the files that the runs report (rule 5, "Plan file blocks"). Keep the "As read" text of each file that is still there. Tell me which files are new and which are gone. A file that is gone, with a new file of the same title and service, is a replaced file: tell me that it was replaced.
    - Read each new and each replaced file yourself, with the Read tool and its path in the attachments folder. The agents cannot open files. Read an image (PNG, JPG, GIF, WebP) as an image. Read a text file, a log or a PDF as text, a large one in parts.
    - Write in the "As read" column what the file tells for the ticket. For an image: the screens, the flow (the order of the steps and what the user does at each step), the texts and labels, the states and the error messages that it shows. For a text file: the facts that the ticket needs, for example the error messages, the values and the steps to reproduce. Write each fact that a requirement or a step can use, so that the analysis can work from the plan file. For a file that you cannot read (for example an archive, a video or a Word file), write `not read: <file type>` and tell me.
    - A ticket attachment is part of the description or the comment where it was found. It is a source of requirements with the same weight (rule 6). When the attachment and the text of the ticket disagree, it is a conflict (rule 6.4). An MR attachment is not a source of requirements: use it as information for the plan.

### Refs

| Ref | Item | Where the ref comes from |
|---|---|---|
| `S<n>` | Step | The step number |
| `CH<n>` | Item of the change list of the ticket description | The change number. The page gives it; no block in the file. |
| `AC<n>` | Acceptance criterion | The position in the acceptance criteria list, struck items included. The page gives it; no block in the file. |
| `R<n>` | Requirement | The next free number |
| `U<n>` | Plan update | The next free number |
| `D<n>` | Decision | The next free number |
| `Q<n>` | Plan question | The next free number |
| `G<n>` | Gate event | The next free number |
| `CC<n>` | Ticket comment, ticket reply or change entry | The next free number |
| `CR<n>` | Reply block for the ticket | The next free number |
| `T<n>` | Thread section | The next free number |
| `GC<n>` | Review comment | The next free number |
| `GR<n>` | Reply block for a thread | The next free number |
| `F<n>` | Follow-up | The next free number |

1. A new item gets the next free number of its prefix: the highest number of that prefix in the file, plus 1.
2. A ref never changes and is never used again, also when its item is dropped or not needed.
3. `S`, `CH` and `AC` come from numbers that already exist. An `AC` ref follows the list position, so a criterion that is added to the ticket later can move the refs below it.
4. The ref is the element id of its block: `<section class="step" id="S4">`, `<article class="update" id="U24">`, `<div class="reply" id="CR3">`. A block has no other id. A hold names a block by its ref.

### Plan file blocks

The plan template holds the containers. Add each block to its container. Do not add blocks of your own.

| Block | Container |
|---|---|
| Gate state and gate event | `#gate` |
| Requirement | `#requirements` |
| Problem in simple terms | `#explain` |
| Step | `#plan` |
| Implementation details entry | `.impl` of a step or of a plan update |
| Plan update | `#plan-updates`, newest last |
| Decision (optional) | `#decisions` |
| Plan question (optional) | `#plan-questions` |
| Dependencies | `#dependencies`: first the line `Base branch <code><base branch></code>.` (`/tf-analyze` writes it: the base branch is the branch where `/tf-analyze` ran). `/tf-branch` replaces it with a line with the ticket branch, the base branch and the MR (it starts with `Ticket branch <code><branch></code> from <code><base branch></code>.`, which "Ticket of the branch" in rule 1 searches for), and a table with each related ticket, its relation, its status, its branch, its MR state and the time that you read it ("Read", rule 5.7). A branch, MR or PR that the ticket, a comment or an attachment links to, and that belongs to no related ticket, gets a row with `–` as the ticket and `linked` as the relation. |
| Follow-up | `#follow-ups`, in the order they were agreed (rule 13) |
| Ticket comment, change entry | `#clickup-comments`, in date order |
| Ticket reply block | `#clickup-replies` |
| MR description | `#mr`: the MR in `#mr-id` and the text to paste in `.mr-text` |
| Thread section | `#threads`, newest thread last |
| Review comment, thread reply block | the thread section. A reply block that starts a new thread: the end of `#threads` until it is posted (rule 5.14). |
| Attachments | `#attachments`: one table with one row for each file in the attachments folder. The columns: the file as a link with the path relative to the plan file (`attachments/<service>/<file name>`, the file name of the `path` that the agent reports) and its title as the text; the source (the ticketing system and where it was found, or `MR`); the size; "As read": what the file tells for the ticket, or `not read: <file type>` (rule 5.21). A requirement that comes from an attachment names its title in `data-source`. Older plan files do not have this container. |
| Last sync | `#desc-updated`, `#desc-read`, `#clickup-read` and `#source-read`; the project in `#project-dir` and `#repo` (rule 5.18) |
| Ticket description as read | `#description`: the Markdown text in one `<script type="text/markdown">` |

`#open-questions` is filled by the script. Do not write to it.

No command writes decisions or plan questions on its own. Add them when I ask, or when a step cites `D` or `Q` refs that the file does not hold yet. The page hides their boxes while they are empty.

Times: write `YYYY-MM-DDTHH:MM`, with seconds and `Z` when the source gives them. Read times (rule 5.7) always have seconds and `Z`. Write `not given` when the source has no value. The page shows a time as written and does not convert it.

**Gate**

```html
<div id="gate" data-state="open" data-resume="/tf-check-step 3">
  <article class="gate-event" id="G1" data-state="open" data-date="2026-10-20T09:12">The reason, with refs.</article>
</div>
```

- `data-state` of `#gate`: `open` or `complete` (rule 12). The plan template starts with `open`.
- `data-resume`: when the gate opens again during loop 2, the loop 2 command to continue with after it is complete. Leave it out in the first round of loop 1.
- `data-pending="clickup"`: `/tf-review-read` found ticket changes that `/tf-read-answers` has not processed yet (rule 12.6). Leave it out otherwise.
- Each change of the state adds a gate event, newest last: `data-state` is the new state, the text is the reason, and for `complete` the date of my confirmation.

**Requirement**

```html
<article class="req" id="R1" data-state="clear" data-source="CH1, AC2, CC3">What the ticket asks for, as it stands now.</article>
```

- `id`: `R` and the next free number.
- `data-state`: `clear`, or `open` while a question reply or plan question touches it. Name the open question by its ref in the text.
- `data-source`: where the requirement comes from, as refs (`CH`, `AC`, `CC`, `GC`) or in words.
- A requirement tells the current state. When an answer or a comment changes it, rewrite its text, add the source to `data-source` and add a plan update for each step that it changes. A requirement that the ticket drops: write "Dropped:" and the reason at the start of the text. Keep its ref.

**Problem in simple terms**

```html
<div id="explain">
  <p>What goes wrong, as a user or the business sees it.</p>
  <p>Why it goes wrong today, in plain words.</p>
  <p><b>The fix:</b> what changes.</p>
  <p><b>Open:</b> each open point in a few words, who decides it and its ref (Q2), or "nothing".</p>
  <p><b>One technical catch:</b> a side effect a reader would not expect, with its ref (S1, U2). Leave it out when there is none.</p>
</div>
```

- Write it for a reader who does not know the code. Name a file, a function or a field only when the reader needs it to follow the problem, and explain it in the same sentence.
- Keep it short: about ten sentences. Use a list only for things that are compared or counted.
- `/tf-analyze` writes it. Every command that changes a requirement, adds a plan update, answers a question or changes a step rewrites it so that it tells the current state. It has no ref and no history.
- Name the person who decides an open point by name, not by role: "Nora decides", not "the ticket creator decides".

**MR description**

```html
<div id="mr" data-written="yes">
  <p class="mr-meta">For MR <span id="mr-id">!2868</span>. ...</p>
  <script type="text/markdown" class="mr-text">Only the text to paste.</script>
  <p class="mr-meta mr-release-meta">Release steps for the ticket: paste them into the ticket.</p>
  <script type="text/markdown" class="mr-release">PRE RELEASE STEPS ...</script>
  <p class="mr-meta mr-note-meta">...</p>
  <script type="text/markdown" class="mr-note">The ticket comment for the first push.</script>
  <details class="fold">How to fill it in</details>
</div>
```

- The plan template holds the block with a skeleton in `.mr-text` and `data-written="no"`. The page hides the box until `data-written` is `yes`.
- `/tf-mr-description` replaces the skeleton with the text to paste and sets `data-written="yes"`. When it runs again, it changes the text in place. It has no ref and no history.
- `#mr-id`: the MR as the source code system names it (`!2868` on GitLab, `#412` on GitHub).
- `.mr-text`: only the text to paste, as raw Markdown (rule 5.16). Keep the order of the skeleton, delete each section that has nothing to say, and follow "How to fill it in" and the MR rules of the project file.
- `.mr-release` with its `.mr-release-meta` line: the release steps that I paste into the ticket, as raw Markdown. Only when the changes need steps by hand before or after the deploy ("How to fill it in", "Pre-release steps, Post-release steps"). Start with the line `PRE RELEASE STEPS`, then the numbered steps; then the line `POST RELEASE STEPS`, then its numbered steps. Leave out a part that has no step. The steps are the same as the release step sections of `.mr-text`. The plan template does not hold this block: `/tf-mr-description` adds it after `.mr-text` when there are steps and removes it when there are none.
- `.mr-note`: the ticket comment I post after the first push, as raw Markdown. Three lines: `BRANCH PUSHED (Ready for Code Review)`, `MR: <link to the MR>` and `Reviewer Assigned: <person>`. It is never for a push after review comments. Keep the placeholder until the MR or the reviewer is known.

**Follow-up**

```html
<article class="follow-up" id="F2" data-source="GC5" data-file="follow-ups/xxxxx-state-checks-one-method.html" data-ticket="">
  <h3>One method for the order state checks</h3>
  <p>What the follow-up asks for and why it moves out of this ticket, in one to three sentences.</p>
</article>
```

- `id`: `F` and the next free number. `data-source`: the ref of the requirement or comment that it comes from.
- `<h3>`: a short title. `<p>`: the short description. The details go in the follow-up file, not here.
- `data-file`: empty until `/tf-follow-up` writes the follow-up file. Then the path of the file relative to the plan file: `follow-ups/<file name>`.
- `data-ticket`: empty until I tell you the number of the follow-up ticket in the ticketing system. Then the number.
- An older plan file has no `#follow-ups`: add the Follow-ups box of the plan template after the Dependencies box, and move the follow-up rows of `#dependencies` into follow-up blocks.

**Step**

```html
<section class="step" id="S4" data-status="open" data-depends="S2, S3">
  <h3>4. Short step title</h3>
  <p>Requirements: R1, R3. Changes: 3, 4. Acceptance criteria: 2. Files: ... Reuses: ... Checked: ... Assumed: ...</p>
  <ul class="tests"><li>Test: what it proves</li></ul>
  <div class="impl">
    <article class="impl-entry" data-date="2026-10-24">Files, functions, approach, tests</article>
  </div>
  <script type="text/markdown" class="subtask-text">Only the text to paste.</script>
</section>
```

- `id`: `S` and the step number. `<h3>` starts with the step number.
- `data-status`: `open`, `implemented, not pushed` or `pushed` (rule 4).
- The `<p>` starts with `Requirements: <refs>.`, then `Changes: <numbers>.` and `Acceptance criteria: <numbers>.` A change number is the number of the item in the change list of the ticket description. An acceptance criterion number counts the items of the acceptance criteria list from 1, struck items included. `Decisions: <refs>.` can follow in the same form. The page links the refs and numbers to their blocks and to the ticket description.
- After `Reuses:` the `<p>` holds `Checked: ...` and `Assumed: ...` (rule 15.4).
- `data-date` of an implementation details entry: the date of the entry.
- `data-depends` and `.subtask-text`: only `/tf-subtasks` writes them (rule 16). `data-depends` holds the refs of the steps that this step depends on, separated by commas; leave it out when there are none. `.subtask-text` comes after `.impl`.

**Plan update**

```html
<article class="update" id="U1" data-date="2026-10-24" data-step="4" data-implemented="no" data-hold="no"
         data-comment="COMMENT-ID" data-thread="146376">
  <p>What changes and why. Cites the requirement, the comment or the question by its ref.</p>
  <div class="impl"></div>
</article>
```

- `id`: `U` and the next free number.
- `data-date`: the date of the plan update. The page groups the plan updates by it.
- `data-step`: the step number, or several numbers separated by commas (`3, 4`).
- `data-implemented`: `no`, `yes` or `dropped`.
- `data-hold`: `no`, or the ref of the question reply that the plan update waits for (rule 4, on hold), for example `CR3`.
- `data-comment`: the ID of the comment or change entry that caused the plan update. Leave it out when a review agent caused it.
- `data-thread`: when a review comment caused it, the `data-thread` of that comment's thread section (the thread ID, not the ID of the comment). Leave it out otherwise.

**Decision**

```html
<article class="decision" id="D1" data-date="2026-10-18">
  <h3>The question that was decided</h3>
  <ul><li>A. First option</li><li>B. Second option</li></ul>
  <p class="picked">Picked: A, and why.</p>
</article>
```

- `id`: `D` and the next free number. `data-date`: the date of the decision. The `<h3>` does not repeat the ref.

**Plan question**

```html
<article class="pq" id="Q1" data-date="2026-10-18">
  <h3>The question</h3>
  <p>Default: the plan's default. Alternatives: the other options.</p>
  <p class="answer">The answer, without an "Answer:" label.</p>
</article>
```

- `id`: `Q` and the next free number. `data-date`: the date of the question.
- `.answer`: empty until there is an answer. When I accept the default, write "Default accepted". The page adds the label.

**Ticket comment or change entry**

```html
<article class="comment" id="CC1" data-kind="comment" data-id="CLICKUP-COMMENT-ID" data-url="CLICKUP-COMMENT-LINK" data-author="name"
         data-created="2026-10-20T09:12" data-updated="2026-10-20T09:12" data-read="2026-10-24T10:00" data-outcome="in plan">Comment text</article>
```

- `id`: `CC` and the next free number. `data-id`: the comment ID in the ticketing system.
- `data-kind`: `comment`, `ticket edit` or `dependency change`.
- `data-url`: the link to the comment or reply (rule 1). A change entry has none.
- `data-outcome`: rule 7.1.

**Thread section and review comment**

```html
<section class="thread" id="T1" data-thread="146376" data-discussion="DISCUSSION-ID" data-resolved="no" data-read="2026-10-24T10:00:12Z">
  <h3>Short title</h3>
  <article class="comment" id="GC1" data-kind="comment" data-id="146376" data-url="MR-COMMENT-LINK" data-author="name" data-file="src/x.ts"
           data-line="42" data-created="..." data-updated="..." data-read="..." data-head="MR-HEAD-SHA" data-outcome="change">Text</article>
</section>
```

- `id` of a thread section: `T` and the next free number. Of a review comment: `GC` and the next free number; its `data-id` is the comment ID in GitHub or GitLab.
- `data-thread`: the thread ID (rule 4). Set it once. Do not change it.
- `data-discussion`: the full thread key (rule 5.13).
- `data-resolved`: `yes` or `no` when the source code system gives the resolved state (rule 5.13). Leave it out otherwise.
- `data-read`: the read time (rule 5.7) of the read that wrote `data-resolved`.
- `<h3>`: a short title for the thread.
- `data-head` of a review comment: the full MR head commit when you first record the comment. Do not change it on an edit or on a later read.
- `data-file` and `data-line`: the file and line of a comment on the code. Leave them out for a general comment.
- `data-outcome`: rule 7.2. The order of comments and reply blocks in a section: rule 5.14.

**Reply block**

```html
<div class="reply" id="GR7" data-kind="question" data-for="Felix" data-comment="COMMENT-ID"
     data-posted="no" data-answered="no" data-contains="" data-url="">
  <script type="text/markdown" class="reply-text">Only the text to paste.</script>
  <p class="answer"></p>
</div>
```

- `id`: `GR` and the next free number for a reply block in `#threads`, `CR` and the next free number for one in `#clickup-replies`.
- `data-kind`: `question` or `confirmation` (rule 4). `data-for`: the person that it is for.
- `data-comment`: the ID of the comment that it answers. Leave it out when the question does not answer a comment.
- `data-posted` and `data-answered`: `no` or `yes`. `data-answered` can also be `default`: a posted question reply in `#clickup-replies` without an answer, for which loop 1 uses its "My preference" answer (rule 12.8).
- `data-needed`: leave it out, or set `no` when I tell you that the reply is not needed any more. The page then does not list the reply under "Needs me". Do not set it on a posted reply.
- Older plan files can hold a combined reply (`data-kind="combined"` with `data-contains`). Keep it as it is. Do not write a new one: the Copy button of "My ticket replies" copies the question replies to post as one comment (`/tf-ask`).
- `data-url`: the link to my posted comment (rule 5.9). Empty until it is posted.
- `.reply-text`: only the text to paste, as raw Markdown (rule 5.16). `.answer`: the recorded answer, empty until there is one.

## 6. Conflict rules

1. A ticket comment and the ticket description disagree: obey the comment. This rule also applies to a later edit of the ticket description.
2. Two ticket comments disagree: obey the newer comment.
3. A review comment and the requirements disagree: the requirements stay until the ticket creator answers. The conflict opens the gate (rule 12.5).
4. Each conflict needs a question reply. A conflict with the requirements is a question for the ticket creator in the ticketing system.
5. An answer never causes a new question.
6. Do not make a new question about a plan update that came from an answered question, or whose hold was removed by an answer.

## 7. Outcomes

1. Each ticket comment and change entry that is not mine gets one outcome. Loop 1 sets them (`/tf-analyze`, `/tf-check-plan`, `/tf-read-answers`):
   - `answer`: the comment answers one of my question replies. Check this first.
   - `in plan`: the requirements and the plan cover the comment.
   - `requirement`: the comment adds or changes a requirement.
   - `question`: the comment caused a question reply.
   - `no change needed`: no action.
2. Each review comment that is not mine gets one outcome. Only `/tf-review-triage` sets them:
   - `answer`: the comment answers one of my question replies on the thread. Check this first.
   - `change`: a change that the requirements allow, also a nit (for example a rename or a moved line). It gets a plan update.
   - `ask reviewer`: the comment is not clear, or it leaves a choice that the requirements do not settle. `/tf-review-questions` writes a question reply on the thread.
   - `requirements`: the comment asks for something that the requirements do not allow, or that disagrees with the ticket or a ticket comment. It opens the gate (rule 12.5).
   - `follow-up`: the comment asks for an improvement that the ticket does not need and that does not disagree with it, for example a refactor nearby or a wider fix. It is worth doing later, in its own ticket (rule 13). It changes no requirement and does not open the gate.
   - `no change needed`: for example a question that the code already answers, or praise. Do not reply.

## 8. Test loop

1. Read each of `AGENTS.md`, `CLAUDE.md` and `.claude/CLAUDE.md` in the project root that exists. Do the steps that they give to prepare and run the tests, for example start the containers or seed the database. Then run the tests as the project file tells. If they and the project file give different commands, ask me. If none of them tells, find how the project runs tests: scripts, build tool or CI configuration.
2. Write the tests that the step or plan update gives.
3. Run the tests that the command tells you to run.
4. If a test fails, fix the code. Then run the tests again.
5. Continue until all tests pass.
6. Tell me the last test result.

## 9. Code review procedure

1. Run the `/code-review` skill on the scope that the command gives.
2. Also find these problems: files changed without need, optimizations or refactors that the ticket does not ask for, new code where existing code fits, and code that breaks the code rules of the project file.
3. Fix each real finding. Use the test loop.
4. Give me a list of the findings. For each finding, tell me if you fixed it. If you did not fix it, tell me why.

## 10. Reply rules

These rules apply to the text of each reply block. They do not apply to this file.

1. Ask, do not instruct. Write each disagreement or better idea as a question. Support it with a code reference: `file:line` or a short snippet.
2. End a question by leaving the decision open.
3. Write like a person: short sentences, no headings, no bullet list for one point, no em-dashes, no closing summary.
4. Do not use stock phrases, for example "You're right!", "You're absolutely right", "Great catch!", "Good point!", "Great question!", "Absolutely!", "Certainly!", "Thanks for pointing that out!", "I apologize for the confusion", "Hope this helps!" or "Let me know if you have any questions". Start with the content.
5. The reply must not read as text from an LLM.
6. Write one reply for one comment, with one to three short sentences (rule 10.12), unless the reply needs code. The possible answers of a question (rule 10.11) do not count as sentences. The only exception is the ticket comment of `/tf-ask`: all question replies to post, copied together.
7. Write each question so that it is asked to everyone, or into the void. Do not address a person: no name, no `@` mention, no "you", no "your", no "the reviewer", no "the ticket creator". Use an impersonal form, for example "Would it be better to ...?" or "Is there a reason for ...?". The `data-for` of the reply block still names the person it is for, because only the plan file reads it.
8. A confirmation reply tells what changed, in the follow-up, with the file or the function. It does not thank and does not repeat the comment.
9. Do not write an internal ticket flow ID (rule 5.17) in a reply, a commit message, the MR description, a follow-up ticket or any other text that is copied to another system or to other people. Name the thing itself: the file, the function, the comment or the ticket.
10. The MR description uses only rules 3, 4, 5 and 9. It follows the skeleton and the "How to fill it in" list of `#mr` and the MR rules of the project file. Write only what is directly relevant to the ticket and its changes: not failing tests that the changes do not cause, and not problems that were already there. Do not write the name of any person in it, also not a username or a mention, unless I say so.
11. **Question form.** Each question reply is a numbered question followed by its possible answers, each with a letter, so that the reader can answer with the number and the letter only (for example "1b" or "1a and 2c"):
    - first the question as a numbered list item (`1. ...`), with the context that a reader who does not know the code needs (rule 10.12). If more than one answer can apply together, say so in the question, for example "Which of these apply (one or more)?".
    - then each possible answer as an indented list item that starts with its letter and a closing parenthesis: `a)`, `b)`, `c)` and so on (`   - a) ...`), then the choice, a colon, and what it changes in the ticket or the code (rule 10.12). Give as many answers as there are realistic choices, at least two. They must not overlap, and together they must cover the realistic choices. Write an answer as a choice, not as a recommendation.
    - end the answer that the plan uses if nobody answers with `My preference.`: `   - a) Keep it: these orders are saved, as today. My preference.` Mark one answer in each question. When more than one answer can apply together, mark each answer that the plan uses.

    A reply with one question numbers it `1.`. `/tf-ask` numbers the question replies that are posted together `1.`, `2.`, `3.` and so on, in their order in `#clickup-replies`, each with its own answers from `a)` and its own "My preference" answer. Outside its question, name an answer by the number of the question and the letter, for example `1b`. Keep the numbers and the letters when a question is rewritten, so that an answer that quotes them stays right.

12. **Short replies.** Write each reply short and plain, as a developer types it in a chat or a review thread: the question replies with their answers, the confirmations and every other reply in the ticketing system, on GitHub or on GitLab. Keep every fact that the reader needs; remove the words around the facts.
    - A reply: start with the fact, for example what changed and where, or the open point. Do not repeat the comment, do not say that you agree, do not say what you will do next.
    - A confirmation: one sentence with the change and the file or function.
    - The question: at most two short sentences of context, then the question in one sentence. Give only the facts that the choice depends on, with the code reference. Leave out what the reader already knows, for example their own comment or the text of their ticket.
    - An answer: one line, about 12 words or fewer. The choice in two to five words, a colon, then the effect. Do not repeat the words of the question or of the other answers: write "it", "these orders".
    - Plain words: "keep", "remove", "move", "fails", not "retain", "eliminate", "relocate", "results in a failure".
    - No marks of generated text: no hedging ("it might be worth considering", "potentially"), no filler ("currently", "as it stands", "in order to", "it is important to note", "I have gone ahead and", "as suggested"), no "ensure", "leverage", "robust", "seamless", "additionally", no bold, no asides in parentheses (a code reference is not an aside), no answers padded to the same length.
    - If a word can go and the reader loses no fact, remove it.

    The same text, wordy and short:

    > Not: `a) Retain the existing null check: this ensures that orders without an address continue to be saved as they currently are.`
    > But: `a) Keep it: these orders are saved, as today.`

    > Not: `I have gone ahead and moved the validation logic into the service class as suggested, which should keep the mapper focused on mapping.`
    > But: `Moved it to OrderService::validate().`

Examples. A question, when the ticket says that an order without an address is still saved and a review comment asks to remove a null check:

```markdown
1. Orders without an address must still be saved, so `OrderMapper.php:88` returns null for the address. Should the null check stay?
   - a) Keep it: these orders are saved, as today. My preference.
   - b) Remove it: these orders fail validation.
   - c) Move it to `OrderService`: same behaviour, no rules in the mapper.
```

A confirmation, for "Move this validation into the service":

> Moved it to `OrderService::validate()` in the follow-up.

## 11. Review agents

The plan reviewer and the Rubber ducky know nothing about this flow. Give them the flow rules each time that you start one. They sort each finding as Blocker, Gap or Note.

1. Give the plan reviewer:
   - the path of the plan file and the scope that the command names,
   - the ticket text: the description as read, the acceptance criteria, the requirements and the comments that changed them,
   - the summary of the dependent tickets, the base branch and the ticket branch if it exists,
   - the settled decisions: the decision blocks, the answered plan questions, the answered question replies and the plan updates that they caused,
   - the path of this file and of the project file, and the instruction to obey rules 2, 3, 4 and 6 of this file,
   - these instructions: "Ignore dropped plan updates. Ignore implemented plan updates unless the scope names them. Do not report a question that rule 6.6 exempts. Look first at the `Assumed:` lines of the steps. For each question, say who can answer it: the ticket creator (a requirement) or the reviewer (a review comment)."
2. Give the Rubber ducky:
   - the path of the plan file, the step number or the plan update refs, and the Implementation details entries to review,
   - the requirements and acceptance criteria that the entries cover, quoted,
   - the path of this file and of the project file, and the instruction to obey rules 2, 3 and 4 of this file,
   - this instruction: "Report as a Gap each design choice that the entries leave to the implementer."
3. Record the findings:
   - A Blocker or a Gap with a fix: from the plan reviewer, add a plan update (or, in loop 1, change the requirement); from the Rubber ducky, change the Implementation details entry.
   - A finding with a question for the ticket creator: add a question reply in `#clickup-replies` in the question form of rule 10.11, set the requirement it touches to `open`, and open the gate if it is complete (rule 12.5). A finding with a question for the reviewer: add a question reply in the thread section. Mark each one `not yet posted`. Use the reply rules (rule 10).
   - A plan update that must wait for an answer: mark it `on hold`. Put the ref of its question reply in the hold.
   - A Note without a question: do not record it. Tell me about it.
4. **Question review.** `/tf-ask` and `/tf-review-questions` have the plan reviewer check every question they wrote before I see it. The scope is "open questions". Give the plan reviewer what rule 11.1 lists, plus:
   - the ref of each question reply and its text,
   - the instruction to analyse each question one by one and in depth, and to open the code it names, including third-party code (for example `vendor/` or `node_modules/`), instead of trusting the text,
   - rules 6.6 and 10 of this file, and the instruction to obey them.

   For each question the plan reviewer answers these, with evidence (`file:line` or a quote from the ticket or a comment):
   - **Premise.** Is every fact in the question true? Does the code, the config or the ticket say what the question says?
   - **Already answered.** Do the ticket description, a comment, a requirement, a decision, an answered question or the code already answer it? Then the question is not needed.
   - **Needed.** Does the answer change a requirement, a step or a test? If every answer leads to the same plan, the question is not needed; a default is enough.
   - **Complete.** Does it have the form of rule 10.11: the numbered question, at least two possible answers with letters, and one answer that ends with "My preference"? If more than one answer can apply, does the question say so? Does it give the context that a reader who does not know the code needs? Are the possible answers correct, without overlap and complete? Does each one say what it changes? Does it mix more than one question?
   - **Short.** Does it obey rule 10.12? For each question or answer that can lose words without losing a fact, give the short text.
   - **Right person.** Is it for the person it names?

   For a question about a review comment, the plan reviewer also checks that the conflict or the open choice is real: quote both sides, and say if rule 6 already decides it.

   The plan reviewer gives each question one verdict: **Sound**, **Incomplete** (with the missing part and a rewritten text), **Not needed** (with the evidence) or **Premise wrong** (with the evidence and a rewritten text, or the advice to drop it). Record the verdicts:
   - Sound: leave the question as it is.
   - Incomplete or Premise wrong: rewrite the text of the unposted question reply (rule 10). Do not change a posted reply.
   - Not needed: do not drop it yourself. Tell me the evidence and let me decide. When I say so, set `data-needed="no"` (rule 5, "Reply block").
   - Tell me each verdict with the question's ref and the reason.

   A new question reply that this review writes is also reviewed once. Do not start a second round for it.
5. **Closing a Blocker with a narrow review.** A Blocker of the plan reviewer that needs no question for the ticket creator is closed without a new full review:
   1. Record its fix (rule 11.3). If the Blocker allows more than one valid fix, ask me which one, and record my choice.
   2. Start the plan reviewer with the scope "Blocker fix": the text of the Blocker, and the requirements, steps and plan updates that the fix changed. Give it what rule 11.1 lists. Ask it whether the fix closes the Blocker, and whether the fix contradicts a step, a plan update or the code.
   3. If the narrow review finds no Blocker, the Blocker is closed. Name the closed Blocker and its narrow review in the gate event of the next gate change.
   4. If the narrow review finds a Blocker again, do not start a third round on your own. Tell me, and keep the gate open.

   A Blocker that needs a question for the ticket creator is closed only by the answer (`/tf-read-answers`).

## 12. Requirements gate

1. The gate decides if loop 2 may run. It is `open` until I confirm that the requirements are complete. The plan template starts with `open`.
2. The requirements are complete when all these checks pass:
   1. **Coverage.** Each item of the change list and each acceptance criterion that is not struck is in the `data-source` of a requirement. Each requirement that is not dropped is cited by a step, or a decision puts it out of scope.
   2. **No open requirement.** No requirement has `data-state="open"`.
   3. **No open question for the ticket creator.** No question reply in `#clickup-replies` is unposted or posted without an answer, except the ones that I set `data-needed="no"` and the ones with `data-answered="default"` (rule 12.8).
   4. **No open plan question.** Each plan question has an answer, or "Default accepted".
   5. **No deciding assumption.** No `Assumed:` line of a step decides the design.
   6. **No hold.** No plan update is on hold for a question reply in `#clickup-replies`.
   7. **Answers read.** The ticket read time in Last sync is later than the time that the newest question reply was posted, and later than the newest gate event.
   8. **Review.** The plan reviewer, with the scope "completeness", finds no Blocker, or each Blocker that it finds is closed (rule 11.5). Give it this instruction too: "Report as a Blocker each requirement that two developers could build in different ways, and each acceptance criterion that no test can check."
3. Only `/tf-check-requirements` sets the gate to `complete`, and only after I confirm. It adds a gate event with the date.
4. **Gate check.** `/tf-subtasks` and each loop 2 command start with it, except `/tf-review-read`, `/tf-review-triage`, `/tf-set-statuses` and `/tf-set-status`. Read `#gate`. If `data-state` is not `complete`, stop. Tell me the reason of the newest gate event and the next loop 1 command. If `#gate` has `data-pending="clickup"`, stop. Tell me to run `/tf-read-answers` first.
5. **Opening the gate.** Set `data-state="open"` and add a gate event with the reason when any of these happens while the gate is complete:
   - a ticket edit, a new or edited ticket comment or a dependency change that changes a requirement (`/tf-read-answers` decides),
   - a review comment with the outcome `requirements` (`/tf-review-triage`),
   - a new question for the ticket creator (rule 11.3).

   In loop 2, also write in `data-resume` the loop 2 command to continue with. Tell me that loop 2 is paused and the next loop 1 command.
6. **Ticket changes during loop 2.** `/tf-review-read` does not record or judge ticket changes, and does not open the gate. When it finds a ticket edit, a new or edited ticket comment that is not mine, or a dependency change, it sets `data-pending="clickup"` on `#gate`. This pauses loop 2 (rule 12.4) without a new confirmation. `/tf-read-answers` processes the changes and removes `data-pending`. It opens the gate only when a change changes a requirement (rule 12.5). If no requirement changed, the gate stays complete and loop 2 continues.
7. While the gate is open, loop 1 runs: `/tf-ask` posts the questions, `/tf-read-answers` reads the answers and changes the requirements and the plan, and `/tf-check-requirements` checks again.
8. **Complete with default assumptions.** I can continue to loop 2 without the answers of posted questions. Then loop 1 uses the "My preference" answer of each such question (rule 10.11). `/tf-check-requirements` offers it only when all these are true:
   - Only checks 2, 3 and 6 of rule 12.2 fail.
   - Each ref that makes them fail is a posted question reply in `#clickup-replies` without an answer, or a requirement or plan update that waits only for such a reply. An unposted question is not covered: post it first (`/tf-ask`), or I set `data-needed="no"`.
   - Check 7 passes: the newest answers are read.

   When I choose it, `/tf-check-requirements` does this for each such question reply:
   - Set `data-answered="default"`. Write the default in `.answer`, for example "Default: 1a. No answer yet."
   - Apply the "My preference" answer as an answer is applied (`/tf-read-answers` step 8, items c and d): change the requirements that it settles and set them `clear`, and remove or drop the holds. Name the question reply in the `data-source` of each requirement that it changes.

   The gate event that completes the gate names the question replies: "Requirements confirmed complete with default assumptions: CR3, CR4". The gate is `complete`, so loop 2 runs as usual. The page shows the state "Completed with default assumptions" while a question reply has `data-answered="default"`.

   A later answer to such a question: `/tf-read-answers` records it and sets `data-answered="yes"`. If the answer is the "My preference" answer, nothing else changes: tell me that the default is confirmed. If it is another answer, it changes requirements, and the gate opens (rule 12.5).

## 13. Follow-up tickets

A follow-up ticket is work that came out of this ticket and is not done in it. It is done later, in its own ticket. Examples: a part of the ticket that the ticket owner moves to the backlog, or an improvement that a reviewer asks for after the MR.

Two steps find follow-ups: `/tf-read-answers` when an answer or a comment moves part of the ticket to later work, and `/tf-review-triage` for a review comment with the outcome `follow-up` (rule 7.2). When I agree, they add a follow-up block to `#follow-ups` (rule 5, "Follow-up"): a title, a short description and the source. They do not write the follow-up file. I run `/tf-follow-up` when I want the follow-up files: it writes the file of each follow-up block that has none (items 1 to 6), and links the block to it (item 7).

1. Write one HTML file for each follow-up ticket in the follow-ups folder (rule 1). Copy the follow-up template (rule 1) and fill it in. Do not write the page structure yourself. Replace `{{TICKET}}` with this ticket's number and `{{FOLLOW_UP}}` with the follow-up ticket's number, or with `xxxxx` while the follow-up ticket does not exist yet.
2. Name the file `<follow-up ticket number>-<short-name>.html`, for example `869fjnw8d-remove-transactions.html`. If the follow-up ticket does not exist yet, use `xxxxx-<short-name>.html`, for example `xxxxx-remove-transactions.html`. When I tell you its number, rename the file.
3. Build the ticket box like a ticket description, because I copy it into the ticketing system. Write "none" in a part that does not apply. Describe the wanted behavior, not the implementation: the developer of the follow-up ticket decides how to build it.
   - **Introduction**, with no heading: where the work came from, why this ticket does not do it, and what it depends on.
   - **Why**: the current behavior and why it is a problem, as a user or a consumer of the code sees it. Name files and lines (`file:line`) only as pointers to where the behavior comes from.
   - **Change**: numbered items, each one wanted behavior: what happens, for which input or case, as a user or a consumer of the code sees it. Write each edge case as behavior in its item. An item can end with the files and lines to look at, as a guideline ("See `OrderMapper.php:88`."). Do not tell how to change the code: no functions or classes to add or change, no code, no implementation steps, no design.
   - **Acceptance criteria**: a checklist of behavior that someone can check from outside the code.
4. Outside the ticket box, the file also has:
   - **Title and links** in the header: the ticket title, the follow-up ticket when it exists, this ticket, and the comment or thread that the follow-up came from.
   - **Questions for the ticket owner**: they are not part of the description. I ask them in a ticket comment.
   - **Text to paste**: the ticket box as Markdown (`## Why`, `## Change`, `## Acceptance criteria`), in one block with a Copy button. If the follow-up ticket exists already, show its current description verbatim, and give only the addition to paste below it.
5. Base each claim on the code, the ticket or the comments, not on memory. Give the line numbers with the branch or the commit that they are from.
6. Do not create or change the ticket in the ticketing system. I create it and I paste the text (rule 2).
7. Link the follow-up block to its file: write the path in `data-file`. When I tell you the number of the follow-up ticket, rename the file (item 2), write the number in `data-ticket` and the new path in `data-file`, and replace `xxxxx` in the file with the number.
8. A follow-up from a review comment gets a reply on its thread (`/tf-review-replies`), only after the follow-up ticket exists: one or two sentences that the point moves to a separate ticket, with its link (rule 10). A follow-up from the ticket owner gets no reply: the owner decided it.

## 14. Test value

`/tf-analyze` keeps a planned test only if it has value.

A test has value if it **can fail for a reason that a user or a consumer of the code cares about, and only for such a reason**. A consumer is anything that uses the code from outside: another service, a client of the API, a job, a scheduled task or another module. A test must meet all four criteria:

| # | Criterion | Question |
|---|---|---|
| 1 | **It can fail** | Does a realistic change of the code make it fail? Check with a quick mutation: change the code, run the test, then restore the code. Prepare and run the test as rule 8.1 tells: the steps of `AGENTS.md`, `CLAUDE.md` and `.claude/CLAUDE.md`, then the command of the project file. |
| 2 | **It protects a contract** | Does it check behavior that the public interface, the docs or the ticket promise? Or behavior a consumer relies on (a response shape, a stored value, an event, a status, a side effect)? |
| 3 | **It adds something** | Does a bug that it catches go unnoticed without it? Or does another test, a test of a lower layer or a check in the build already catch the same bug? |
| 4 | **It fails only for real breaks** | Does it stay green when the code changes but the behavior does not (a refactor, a rename of internals, a change of a value that the contract does not fix)? |

- Do **not** delete a test only because it is small, simple or fast. A one-line check of a contract value has value if no other test checks it (criterion 3). The same applies to a list of contract values: each item is trivial, but together they are the contract.
- If a gap is in a path that an existing test already sets up, add an assertion to that test. Do not write a new test.

## 15. Plan research

`/tf-analyze` checks what a change depends on before it writes the step. A step that rests on a guess about the framework, the config or an existing test is not ready.

1. **Trace each new or changed setting to the code that reads it.** This covers a config key, a queue, a connection, an option or an env value. Open the code that uses it, including third-party code (for example `vendor/` or `node_modules/`). Write what that code does with the value and give the file and line. Do not rely on memory of how a package works.
2. **Find every reader of an old value.** Search the code and the tests for each name, constant or value that the step changes or moves (for example a queue name). Put each place that must change, and each test that will fail, into the step.
3. **Cover every environment.** If the config has per-environment blocks or overrides, list each block the step touches. A change that is missing in one block leaves that environment without it.
4. **Mark each claim.** In the step, write `Checked:` for what you read in the code, with the file and line, and `Assumed:` for what you did not read. An assumption that decides the design must be read before the step is final, or it becomes a plan question (`Q`) or a question for the ticket creator.
5. **Check the other end of a value that two places must agree on.** Example: a threshold keyed by queue name must match the key the monitor actually computes. Add a test for it if a mismatch would fail without any error.
6. **Read the related sources** (rule 1) for each API, event, message, table, file format or shared value that a step adds, changes or removes.
   - If the local path exists on this host, read it there.
   - If not, and the related source has a repository URL, read its clone in the sources cache (rule 1). The first time in a command, get the current commit: if the clone folder does not exist, run `git clone --depth 1 --single-branch --branch <branch> <URL> <clone folder>` (leave out `--branch <branch>` for the default branch). If it exists, reuse it: run `git -C <clone folder> fetch --depth 1 origin <branch, or HEAD for the default branch>`, then `git -C <clone folder> reset --hard FETCH_HEAD`. If a git command fails, tell me the error.
   - If neither exists, tell me, and mark each claim about that source as `Assumed:`.
   - Find each place in the related sources that uses the changed item. Write each place under `Checked:` with its path and line. For a clone, also give the short commit SHA (`git -C <clone folder> rev-parse --short HEAD`), for example `Checked: app2@1a2b3c4 src/orders/client.js:42`.
   - A related source that must change is not a step of this ticket (rule 2.10): write a question for the ticket creator about who changes it and when.

## 16. Sub-tasks

When other people build the ticket, `/tf-subtasks` ends the analysis instead of loop 2. It splits the plan into sub-tasks and writes the text of each sub-task for the person who builds it. It writes no code. It runs after the gate is complete (rule 12.4), and only while every step is `open`.

1. **Sub-task.** A step is a sub-task when one person can build it alone:
   - on its own branch from the base branch, with its own MR, after the sub-tasks that it depends on are merged,
   - its tests pass on that branch, and its MR can be reviewed and merged alone without breaking the base branch,
   - it does not change the same code as another sub-task, unless it depends on that sub-task.
2. **Dependency.** Sub-task A depends on sub-task B when A needs code, data or config that B adds or changes. Write only the dependencies that are needed, because each one stops parallel work. A step does not depend on itself, and the dependencies have no cycle. `check-plan.js` checks the refs and the cycles.
3. **Split and move.**
   - Split a step that does more than one sub-task can do, or that two people can build in parallel. The new part is a new step (rule 5.4). Add a plan update to the old step that names what moves to the new step.
   - When two steps cannot be built apart, move the work of one into the other with a plan update. The step that has no work left gets no sub-task text.
4. **Sub-task text.** Each step that is a sub-task has a `.subtask-text` (rule 5, "Step"): the description of a sub-task in the ticketing system, as raw Markdown (rule 5.16), without internal ticket flow IDs (rule 5.17). The `<h3>` of the step is the name of the sub-task. The text tells the current state: the step with its active plan updates. Write it for a developer who does not know the ticket:
   - **Introduction**, with no heading: what the sub-task builds and why, and the ticket link (rule 1).
   - **Depends on**: the names of the sub-tasks that must be merged first, or "none". Its branch starts from the base branch after they are merged.
   - **Change**: numbered items. Each item is one wanted behavior, with the files and the existing code to use as pointers (`file:line`).
   - **Acceptance criteria**: a checklist that someone can check from outside the code.
   - **Tests**: each test and what it proves (rule 14).
   - **Assumptions**: only when a requirement that it covers uses a default answer (rule 12.8). The default, and that a later answer can change the sub-task.
5. **Review.** Start the plan reviewer with the scope "sub-tasks". Give it what rule 11.1 lists, rule 5.17 and this instruction: "Check each sub-task: can one developer build, test and merge it on its own branch after the sub-tasks that it depends on are merged? Report as a Blocker: a requirement or an acceptance criterion that no sub-task covers, a missing dependency, a dependency that is not needed, two sub-tasks without a dependency that change the same code, and a sub-task text that leaves a design choice open." Record the findings (rule 11.3). Close each Blocker without a question with a narrow review (rule 11.5). A question for the ticket creator opens the gate (rule 11.3): the next command is `/tf-ask`.
6. **Done.** The analysis is complete when the review finds no Blocker, or each Blocker is closed. Run `/tf-subtasks` again after a requirement changes (the gate opens, then `/tf-check-requirements` closes it): it writes the sub-task texts again and tells me which texts changed, so that I tell the people who build them.
