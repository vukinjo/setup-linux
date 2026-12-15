---
description: I13 (loop 2). Write the implementation details of the review fixes and get a Rubber ducky review.
argument-hint: [ticket]
---

Arguments: $ARGUMENTS
The first argument is the ticket number. It is optional: without it, find the ticket of the branch (rules.md rule 1, "Ticket number"). Below, `<ticket>` is the ticket number and "the plan file" is `~/projects/ticket-flow-tickets/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them.
2. Do the gate check (rules.md rule 12.4).
3. Find each active plan update in the plan file that is not implemented.
4. For each one, write the planned changes: the files, the functions, the approach and the tests. Add them as a dated entry in the Implementation details of the plan update.
5. Start the Rubber ducky (rules.md rule 11.2). Give it the plan update refs and the entries.
6. Record its findings (rules.md rule 11.3). Change the entries for each Blocker and each Gap.
7. Tell me what the Rubber ducky found, with the labels, what you changed, what you did not change and why.
8. Do not write code.
