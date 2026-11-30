# General
- Intermediate scripts: for a calculation, a text change in many files or any other one-off script, use Bun (`bun -e` or a script file in the scratchpad) or a shell script. Do not use Python or Perl. Use `sed` or `awk` only for a trivial one-line change.
- Run JavaScript packages with `bunx`, not `npx` or another runner.
- Do not quietly reinterpret the requirements. If a requirement is unclear or seems wrong, ask.
- Explore and Plan agents do not load this file. When you start one, give it the rules that apply to its task.

# Git
- Do not run `git commit`, `git push` or `git checkout` (checkout can discard changes in the working tree). To create a branch, use `git switch -c <branch>`.
- Write commit messages and scripts for me. I commit, push and run them.
- If a task needs a forbidden action, stop and ask me.

# Service agents
- Use the `github`, `gitlab` and `clickup` agents for every query about GitHub, GitLab or ClickUp: pull and merge requests, reviews, comments, issues, tasks, pipelines, job logs, releases and repository data.
- Do not call these APIs yourself: no `curl`, `gh`, `glab`, `fetch`, Bun script or web fetch.
- The agents are read-only. If a task needs a write, give me the text or the command and I run it.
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
