---
description: I9 (loop 2). Read the new review comments on the MR, and check the ticket for changes since the last read.
argument-hint: [ticket]
---

Arguments: $ARGUMENTS
The first argument is the ticket number. It is optional: without it, find the ticket of the branch (rules.md rule 1, "Ticket number"). Below, `<ticket>` is the ticket number and "the plan file" is `~/projects/ticket-flow-tickets/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them.
2. Note the previous read time in `#source-read` (rules.md rule 5.7). Use the source code agent. Read the MR of the ticket branch: its URL, its state, its head commit, the `Read at` time and all review comments. For each comment, get the comment ID, its thread (rules.md rule 5.13), the author, the created time, the last-updated time, the file and the line. For each thread, get its resolved state if the source code system gives it.
3. Ignore system notes and events (rules.md rule 5.11).
4. If the MR is merged or closed, tell me and stop. The flow for this ticket ends.
5. Process my comments (rules.md rule 5.9).
6. Find out if a new review round started (rules.md rule 5.12).
7. Find what is new and what changed since the previous read time (rules.md rule 5.7): new and edited comments, the MR state, the head commit and the resolved states. Record each new review comment, in the order of its created time (rules.md rules 5.13 and 5.14). Give it `data-head`: the MR head commit from step 2, and `data-read`: the `Read at` time from step 2.
   - Find its thread section by `data-discussion`. Add the comment to the end of that section.
   - A comment of a thread that has no section gets a new section at the end of `#threads`. Its thread ID is the ID of the first comment of the thread. Give the section a short title.
   - An edit of a recorded comment stays in its place (rules.md rule 5.8).
   - For every thread section, also the ones with no new comment, write the resolved state from step 2 in `data-resolved`, or leave it out (rules.md rule 5.13), and the `Read at` time in `data-read`.
8. Write the MR and its state in `#dependencies` and `#mr-id`. Write the `Read at` time from step 2 in `#source-read` and in the MR row of `#dependencies`.
9. Use the ticket agent. Read the ticket, its comments with the threaded replies, and the dependent tickets. Find what is new and what changed since `#desc-read`, `#clickup-read` and the read times of `#dependencies` (rules.md rule 5.7). Do not record or judge ticket changes here, do not change the ticket read times (`/tf-read-answers` compares against them), and do not open the gate: `/tf-read-answers` does that (rules.md rule 12.6).
10. If the ticket check found a ticket edit, a new or edited comment that is not mine, or a dependency change: set `data-pending="clickup"` on `#gate` (rules.md rule 12.6).
11. Tell me what is new and what changed since the previous read time: the review comments, the MR state, the resolved threads, if a new review round started, and the ticket changes. The next command is `/tf-read-answers` if step 10 set `data-pending`, otherwise `/tf-review-triage`.
