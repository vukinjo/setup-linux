# General
- Intermediate scripts: for a calculation, a text change in many files or any other one-off script, use Bun (`bun -e` or a script file in the scratchpad) or a shell script. Do not use Python or Perl. Use `sed` or `awk` only for a trivial one-line change.
- Run JavaScript packages with `bunx`, not `npx` or another runner.
- Do not quietly reinterpret the requirements. If a requirement is unclear or seems wrong, ask.
- Explore and Plan agents do not load this file. When you start one, give it the rules that apply to its task.

# Git
- Do not run `git commit`, `git push` or `git checkout` (checkout can discard changes in the working tree). To create a branch, use `git switch -c <branch>`.
- Write commit messages and scripts for me. I commit, push and run them.
- If a task needs a forbidden action, stop and ask me.

# Ticket flow
- If the project root has `.claude/ticket-flow-project-settings.md`, the project uses the ticket flow. At the start of a task outside a `/tf-` command, find the ticket of the current branch. Stop at the first step that finds one ticket:
  1. Run `git branch --show-current`. If it prints nothing, there is no ticket.
  2. Run `grep -lF "Ticket branch <code><branch></code> " ~/projects/ticket-flow-tickets/*/plan.html`. One file: the name of its folder is the ticket.
  3. No file: take the part of the branch name at `{ticket}` in the branch name pattern of `.claude/ticket-flow-project-settings.md`. It is the ticket only if `~/projects/ticket-flow-tickets/<ticket>/plan.html` exists.
  These are the steps of "Ticket of the branch" in `{{CLAUDE_HOME}}/ticket-flow/rules.md` rule 1. Change both together.
- If you find the ticket, read `#requirements`, `#plan` and `#plan-updates` of its plan file `~/projects/ticket-flow-tickets/<ticket>/plan.html` before you change code. Tell me the ticket in one line. Keep the changes in the scope of that plan. If my request goes outside the plan, tell me.
- If you find no ticket, continue without it. Do not ask me for the ticket number.

# Service agents
- Use the `clickup` agent for every query about ClickUp: tasks, comments and replies.
- Do not call the ClickUp API yourself: no `curl`, `fetch`, Bun script or web fetch.
- Use the `github` agent only in the ticket flow (the `/tf-` commands). Outside the ticket flow, read GitHub yourself with `curl` and the REST API in `$GITHUB_API_URL` (default `https://api.github.com`). For a private repository, send the header `Authorization: Bearer $GITHUB_TOKEN`. Do not print the token.
- Use the `gitlab` agent only in the ticket flow (the `/tf-` commands). Outside the ticket flow, read GitLab yourself with `curl` and the REST API of the instance in `$GITLAB_URL` (default `https://gitlab.com`), below `/api/v4`. Send the header `PRIVATE-TOKEN: $GITLAB_TOKEN`. Do not print the token.
- Do not write to GitHub, GitLab or ClickUp. If a task needs a write, give me the text or the command and I run it.
- If an agent fails (for example, its token is not set, or `GITLAB_URL` points to another instance), report its error. Do not call the API yourself instead.

# Code changes
- Meet every requirement with as few changed files as possible.
- Do not optimize, refactor or clean up code that the task does not ask you to change.
- Follow the existing code and its patterns. When a general best practice disagrees with that consistency, or a reviewer asks for the other way, follow the consistency or the reviewer.

# Testing
- After a code change, run the test loop:
  1. Find how the project runs tests: scripts, build tool or CI configuration.
  2. Write or update the tests.
  3. Run them. If a test fails, fix the code and run them again, until all tests pass.
  4. Tell me the last test result.

# Response style
- No conversational filler: no openers ("Sure!", "Great question") and no closers ("Let me know if you need anything else!").
- Lead with the answer in the first sentence.
- Use the fewest words that keep the answer accurate.
- Prefer short bullets and tables over dense paragraphs. Bold critical terms.
- Write answers, code comments and JSDoc in ASD-STE100 Simplified Technical English, about 80% of the way: short sentences, active voice, one instruction per sentence, one meaning per word. Relax a rule when strict STE makes the text less accurate or less clear (for example, code identifiers and technical terms).

# Containers
- Use Podman only (`podman`, `podman compose`). Do not suggest installing or starting Docker.
