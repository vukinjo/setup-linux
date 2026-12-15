---
description: A4 (loop 1). Read the ticket again, record the answers and update the requirements and the plan.
argument-hint: [ticket]
---

Arguments: $ARGUMENTS
The first argument is the ticket number. It is optional: without it, find the ticket of the branch (rules.md rule 1, "Ticket number"). Below, `<ticket>` is the ticket number and "the plan file" is `~/projects/ticket-flow-tickets/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them.
2. Note the previous read times: `#desc-read`, `#clickup-read` and the "Read" column of `#dependencies` (rules.md rule 5.7). Use the ticket agent. Read ticket `<ticket>` and all comments, also the threaded replies. Get the IDs, the links, the times (rules.md rule 5.6) and the `Read at` time of the read.
3. Read the dependent tickets again with the ticket agent, and their branches and MRs with the source code agent. Also read each branch, MR or PR that the description, a comment or an attachment links to, as `/tf-analyze` step 6 does, with the new links included.
3a. Download the attachments of the ticket and of the MR of the ticket branch again. Read each new and each replaced file, and update `#attachments` (rules.md rule 5.21). Do this also when step 4 stops. A new or replaced ticket attachment is new, as a new comment is (step 4); an attachment that is gone is changed.
4. Find what is new and what changed since the previous read times (rules.md rule 5.7). If nothing is new or changed, write the new read times, remove `data-pending` from `#gate`, tell me the previous read time and stop.
5. Process my comments (rules.md rule 5.9).
6. Process edits (rules.md rule 5.8). Do this for comments and for the ticket description. For each edit of the ticket description, add a change entry with the kind `ticket edit`. For each dependency change, add a change entry with the kind `dependency change`.
7. For each new comment that is not mine, record it and give it an outcome (rules.md rule 7.1).
8. For each answer to one of my question replies:
   a. Record the answer on the question reply. Mark it `answered`. Give the comment the outcome `answer`.
   b. Do not make a new question (rules.md rule 6.5).
   c. Change the requirements that the answer settles. Set each one to `clear` when no other open question touches it.
   d. For each plan update whose hold is that question reply: if the answer accepts the change, set the hold to `no`. If the answer turns the change down, mark the plan update `dropped`.
   e. If the answer asks for a change, or disagrees with an earlier assumption, add a plan update. Link it to the comment that the answer is in.
   f. If the question reply had `data-answered="default"` (rules.md rule 12.8): when the answer is its "My preference" answer, change nothing else and tell me that the default is confirmed. When it is another answer, items c to e apply, and the changed requirement opens the gate (step 11).
9. For each other change that changes a requirement (also a new, replaced or removed ticket attachment), change the requirement and add a plan update with the step number. If it needs a new step, add a step section with the next free number and the status `open`.
9a. When an answer or a comment moves part of the ticket to later work (for example "do that in a separate ticket" or "move it to the backlog"): mark the requirement "Dropped:" with the reason (rules.md rule 5, "Requirement"), drop the plan updates that only served it, and ask me if I want a follow-up ticket for it. If I do, add a follow-up block for it to `#follow-ups` (rules.md rule 13), and tell me that `/tf-follow-up` writes its file.
10. Apply the conflict rules (rules.md rule 6). For each conflict, add a question reply for the ticket creator in `#clickup-replies`, in the question form of rules.md rule 10.11, and set the requirement to `open`. Mark the reply `not yet posted`.
11. If a requirement changed and the gate is `complete`, open it (rules.md rule 12.5). In `data-resume`, write `/tf-review-triage <ticket>` if a review comment in `#threads` has no outcome, otherwise the loop 2 command that comes next. If no requirement changed, keep the gate as it is.
12. If steps 8 to 10 changed requirements or plan updates, start the plan reviewer (rules.md rule 11.1). The scope is the changed requirements, steps and plan updates. Record its findings (rules.md rule 11.3).
13. Rewrite `#explain` so that it tells the current state.
14. Update `#dependencies` with each status and its read time, and Last sync: the description last-updated time, and the new read times in `#desc-read` and `#clickup-read` (rules.md rule 5.7). Give each new or edited comment the ticket read time in `data-read`. Remove `data-pending` from `#gate` (rules.md rule 12.6).
15. Tell me what is new and what changed since the previous read time, then the next command. If the gate is `complete`, the loop 2 command to continue with: `/tf-review-triage` if a review comment has no outcome. If the gate is open: `/tf-ask` if there are unposted questions, wait for answers if posted questions are open, otherwise `/tf-check-requirements`.
