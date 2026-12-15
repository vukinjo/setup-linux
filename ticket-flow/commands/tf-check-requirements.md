---
description: A5 (loop 1). Check if the requirements are complete. With my confirmation, close loop 1 so that loop 2 can start.
argument-hint: [ticket]
---

Arguments: $ARGUMENTS
The first argument is the ticket number. It is optional: without it, find the ticket of the branch (rules.md rule 1, "Ticket number"). Below, `<ticket>` is the ticket number and "the plan file" is `~/projects/ticket-flow-tickets/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them.
2. If the gate is `complete`, tell me and stop.
3. Do checks 1 to 7 of rules.md rule 12.2. For each check, tell me if it passes, with the refs that make it fail.
4. If a check fails, tell me what is missing and the next command (`/tf-ask` for unposted questions, `/tf-read-answers` when posted questions wait for answers or the answers are not read yet). Keep the gate open.
   - If the failures allow it (rules.md rule 12.8), also offer to continue to loop 2 with the default answers. Show each posted question without an answer, its "My preference" answer and the requirements and plan updates that this answer decides. Ask me to choose.
   - If I choose the default answers, apply them (rules.md rule 12.8). Then do checks 1 to 7 again and go on to step 5.
   - Otherwise stop.
5. Start the plan reviewer (rules.md rule 11.1) for check 8. The scope is "completeness". Record its findings (rules.md rule 11.3).
   - If it finds a question for the ticket creator, tell me, keep the gate open and stop. The next command is `/tf-ask`.
   - For each Blocker without a question, do rules.md rule 11.5: record the fix, ask me if there is more than one fix, and start the narrow review. If a narrow review finds a Blocker again, tell me, keep the gate open and stop.
   - Tell me each Blocker, its fix and the result of its narrow review. When every Blocker is closed, go on to step 6.
6. Show me the requirements, each with its ref and its text, and the plan questions with their answers. Ask me to confirm that the requirements are complete.
7. When I confirm:
   a. Set `data-state="complete"` on `#gate`.
   b. Add a gate event with the state `complete`, the date and the text "Requirements confirmed complete". If a question reply has `data-answered="default"`, the text is "Requirements confirmed complete with default assumptions: <the refs of those question replies>" (rules.md rule 12.8).
8. Tell me the next command: the command in `data-resume` of `#gate` if it has one (then remove `data-resume`), otherwise `/tf-branch`, or `/tf-subtasks` when other people build the ticket (rules.md rule 16).
