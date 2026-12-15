---
description: I14 (loop 2). Implement the review fixes with the test loop.
argument-hint: [ticket]
---

Arguments: $ARGUMENTS
The first argument is the ticket number. It is optional: without it, find the ticket of the branch (rules.md rule 1, "Ticket number"). Below, `<ticket>` is the ticket number and "the plan file" is `~/projects/ticket-flow-tickets/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them.
2. Do the gate check (rules.md rule 12.4).
3. Find each active plan update in the plan file that is not implemented.
4. Implement each one as its latest Implementation details entry tells. Obey the change scope (rules.md rule 3) and the code rules of the project file.
5. Do the test loop (rules.md rule 8). Run the tests of the changed steps and all other tests of the ticket.
6. When the tests of a plan update pass, mark it implemented.
7. Do not change the status of a step.
8. Tell me the test result.
9. When all review fixes are done and all tests pass, do the code review procedure (rules.md rule 9). The scope is the uncommitted changes.
