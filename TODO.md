# To do

## Agent API scripts (`claude/bin/`)

Do the sections in this order. The scripts have no tests, so do not refactor them before step 1 is done.

### 1. Tests

- [x] Add `bun test` tests with a mocked `fetch` and saved API answers for `github-get.js`, `gitlab-get.js` and `clickup-get.js`.
- [x] Add snapshot tests of the output of `pr`, `issue` (GitHub), `mr`, `issue` (GitLab) and `ticket` (ClickUp).

### 2. Speed and robustness

- [x] Send independent requests in parallel with `Promise.all`, at most about 5 at a time (GitHub secondary rate limits):
  - `pr()` in `github-get.js`: 7 GETs one after another.
  - `mr()` and `issue()` in `gitlab-get.js`.
  - The reference reads (`refLines`, up to 30) in all three scripts.
  - The related-task briefs in `ticket()` of `clickup-get.js`.
- [x] Add `AbortSignal.timeout()` to each `fetch` in `agent-http.js` and in `threadStates()` of `github-get.js`. Now a request that hangs blocks the agent until its turn limit.

### 3. Shared helpers in `agent-http.js`

- [x] Move the reference collector (the `add` map with the `where` set), `places`, `CODE` and `CLICKUP_LINK` (3 identical copies) into a shared helper.
- [x] Make one `refLines(refs, label, read)`: at most `MAX_REFS`, a soft read, the "could not be read" line.
- [x] Make one `saveRead(service, name, header, sections, contents)`. ClickUp has it inline in `ticket()`.
- [x] Make one `safeName()` for `fileName` (GitHub, GitLab), the ClickUp ticket file name and `saveDownload`.
- [x] Make one `downloadAll(list, fetchOne)`: the `MAX_FILES` check, the loop and `saveDownload`.
- [x] Move `note()`, `softJson()` and the segment decode of `allowedPath` (`pathSegments(base, path)`) out of GitHub and GitLab.
- [x] Share the constants `PER_PAGE`, `MAX_PAGES`, `MAX_REFS` and `MAX_FILES`.
- [x] Keep paging per script (GitHub `Link`, GitLab `x-next-page`, ClickUp cursor) and keep the security checks per script (`allowedPath`, attachment hosts, redirect rules).

### 4. Simplification

- [x] Replace each command `switch` and its `rest.length !== N` checks with a table, for example `{ pr: [2, pr], issue: [2, issue] }`.
- [x] `clickup-get.js`: make `taskId()` return only the ID. Its `query` is always empty (left over from custom-ID support).
- [x] Give `apiUrl(base, path, query = {})` one query form. Remove ClickUp `url()` with `'k=v'` strings and GitLab `withQuery(path, {})`.
- [x] `github-get.js`: use one `commentBlock` for the comment block of `pr()` and `issue()`.
- [x] Set the `more` flag of a capped list in one way (now `Object.defineProperty` in GitHub, `items.more = true` in GitLab).
- [x] `claude/hooks/bun-script-only.mjs`: make `BIN` a string, not an array with one item.

### 5. Modernization

- [x] Replace the custom `parseArgs` in `agent-http.js` with `parseArgs` from `node:util` (strict mode). Keep the value checks. The error texts change.
- [x] `github-get.js`: count the checks with `Object.groupBy`.

### 6. Attachments in the ticket folder

- [ ] Download the attachments into the ticket folder, one folder per source: `~/ticket-flow/<ticket>/attachments/<service>/` (`clickup`, `gitlab`, `github`). Now they go to `<tmp>/agent-attachments/<service>/`, mixed with the files of other tickets.
  - The script builds the folder from a checked ticket id. The caller does not give a path.
  - A new run makes the folder match the source: it adds new files, replaces changed files and removes the files that the source no longer has.
  - Keep `<tmp>/agent-attachments/` for a read outside the ticket flow (no ticket).
  - Update the header comment of `agent-http.js` ("the scripts write only to ...") and the hooks, if they limit the arguments.
- [ ] Reference the attachments in the plan file: a list with the title, the source (task, MR, issue, comment) and the relative path of each file. Add the section to `ticket-flow/plan-template.html`, and to `check-plan.js` if it checks the sections.

### Do not do

- No TypeScript, no common client base class, no plugin interface: the three APIs differ too much.
