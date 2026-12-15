---
description: I15 (loop 2). Run the code review of the review fixes again by hand (it starts automatically at the end of /tf-review-implement).
argument-hint: [ticket]
---

Arguments: $ARGUMENTS
The first argument is the ticket number. It is optional: without it, find the ticket of the branch (rules.md rule 1, "Ticket number"). Below, `<ticket>` is the ticket number and "the plan file" is `~/projects/ticket-flow-tickets/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them.
2. Do the gate check (rules.md rule 12.4).
3. Do the code review procedure (rules.md rule 9). The scope is the uncommitted changes of ticket `<ticket>`.
