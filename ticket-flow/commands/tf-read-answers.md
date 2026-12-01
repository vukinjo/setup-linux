---
description: A4 (loop 1). Read the ticket again, record the answers and update the requirements and the plan.
argument-hint: <ticket>
---

Arguments: $ARGUMENTS
The first argument is the ticket number. Below, `<ticket>` is the ticket number and "the plan file" is `~/ticket-flow/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them.
2. Use the ClickUp agent. Read ticket `<ticket>` and all comments, also the threaded replies. Get the IDs, the links and the times (rules.md rule 5.6).
3. Read the dependent tickets again with the ClickUp agent, and their branches and MRs with the source code agent.
4. Compare with the plan file (rules.md rule 5.7). If nothing changed, update the ClickUp read time, remove `data-pending` from `#gate`, tell me and stop.
5. Process my comments (rules.md rule 5.9).
6. Process edits (rules.md rule 5.8). Do this for comments and for the ticket description. For each edit of the ticket description, add a change entry with the kind `ticket edit`. For each dependency change, add a change entry with the kind `dependency change`.
7. For each new comment that is not mine, record it and give it an outcome (rules.md rule 7.1).
8. For each answer to one of my question replies:
   a. Record the answer on the question reply. Mark it `answered`. Give the comment the outcome `answer`.
   b. Do not make a new question (rules.md rule 6.5).
   c. Change the requirements that the answer settles. Set each one to `clear` when no other open question touches it.
   d. For each plan update whose hold is that question reply: if the answer accepts the change, set the hold to `no`. If the answer turns the change down, mark the plan update `dropped`.
   e. If the answer asks for a change, or disagrees with an earlier assumption, add a plan update. Link it to the comment that the answer is in.
9. For each other change that changes a requirement, change the requirement and add a plan update with the step number. If it needs a new step, add a step section with the next free number and the status `open`.
9a. When an answer or a comment moves part of the ticket to later work (for example "do that in a separate ticket" or "move it to the backlog"): mark the requirement "Dropped:" with the reason (rules.md rule 5, "Requirement"), drop the plan updates that only served it, and ask me if I want a follow-up ticket for it. If I do, do the steps of `/tf-follow-up` for that requirement (rules.md rule 13).
10. Apply the conflict rules (rules.md rule 6). For each conflict, add a question reply for the ticket creator in `#clickup-replies`, in the question form of rules.md rule 10.11, and set the requirement to `open`. Mark the reply `not yet posted`.
11. If a requirement changed and the gate is `complete`, open it (rules.md rule 12.5). In `data-resume`, write `/tf-review-triage <ticket>` if a review comment in `#threads` has no outcome, otherwise the loop 2 command that comes next. If no requirement changed, keep the gate as it is.
12. If steps 8 to 10 changed requirements or plan updates, start the plan reviewer (rules.md rule 11.1). The scope is the changed requirements, steps and plan updates. Record its findings (rules.md rule 11.3).
13. Rewrite `#explain` so that it tells the current state.
14. Update `#dependencies` and Last sync: the description time and the ClickUp read time. Remove `data-pending` from `#gate` (rules.md rule 12.6).
15. Tell me each change, then the next command. If the gate is `complete`, the loop 2 command to continue with: `/tf-review-triage` if a review comment has no outcome. If the gate is open: `/tf-ask` if there are unposted questions, wait for answers if posted questions are open, otherwise `/tf-check-requirements`.
