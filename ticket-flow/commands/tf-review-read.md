---
description: I9 (loop 2). Read the new review comments on the MR, and check the ticket for changes since the last read.
argument-hint: <ticket>
---

Arguments: $ARGUMENTS
The first argument is the ticket number. Below, `<ticket>` is the ticket number and "the plan file" is `~/ticket-flow/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them.
2. Use the source code agent. Read the MR of the ticket branch: its URL, its state, its head commit and all review comments. For each comment, get the comment ID, its thread (rules.md rule 5.13), the author, the created time, the last-updated time, the file and the line. For each thread, get its resolved state if the source code system gives it.
3. Ignore system notes and events (rules.md rule 5.11).
4. If the MR is merged or closed, tell me and stop. The flow for this ticket ends.
5. Process my comments (rules.md rule 5.9).
6. Find out if a new review round started (rules.md rule 5.12).
7. Record each new review comment, in the order of its created time (rules.md rules 5.13 and 5.14). Give it `data-head`: the MR head commit from step 2.
   - Find its thread section by `data-discussion`. Add the comment to the end of that section.
   - A comment of a thread that has no section gets a new section at the end of `#threads`. Its thread ID is the ID of the first comment of the thread. Give the section a short title.
   - An edit of a recorded comment stays in its place (rules.md rule 5.8).
   - For every thread section, also the ones with no new comment, write the resolved state from step 2 in `data-resolved`, or leave it out (rules.md rule 5.13).
8. Write the MR in `#dependencies` and `#mr-id` if it is not there. Update the source code read time in Last sync.
9. Use the ClickUp agent. Read the ticket, its comments with the threaded replies, and the dependent tickets. Compare with the plan file (rules.md rule 5.7). Do not record or judge ClickUp changes here, and do not open the gate: `/tf-read-answers` does that (rules.md rule 12.6).
10. If the ClickUp check found a ticket edit, a new or edited comment that is not mine, or a dependency change: set `data-pending="clickup"` on `#gate` (rules.md rule 12.6).
11. Tell me each new review comment, if a new review round started, and the ClickUp changes. The next command is `/tf-read-answers` if step 10 set `data-pending`, otherwise `/tf-review-triage`.
