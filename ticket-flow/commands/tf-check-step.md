---
description: I2 (loop 2). Write the implementation details of one step and get a Rubber ducky review.
argument-hint: [ticket] <step>
---

Arguments: $ARGUMENTS
The first argument is the ticket number. It is optional: without it, find the ticket of the branch (rules.md rule 1, "Ticket number"). The second argument is the step number. Below, `<ticket>` is the ticket number, `<step>` is the step number and "the plan file" is `~/projects/ticket-flow-tickets/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them.
2. Do the gate check (rules.md rule 12.4).
3. Read step `<step>`, its requirements and its plan updates in the plan file.
4. Find the work that is not done:
   - If the status of the step is `open`, the full step is not done.
   - If not, only its active plan updates that are not implemented are not done.
5. Write the planned changes for that work: the files, the functions, the approach and the tests.
6. Add the planned changes as a dated entry in the Implementation details of step `<step>`. Put it below the earlier entries.
7. Start the Rubber ducky (rules.md rule 11.2). Give it the step number and the entry.
8. Record its findings (rules.md rule 11.3). Change the entry for each Blocker and each Gap.
9. Tell me what the Rubber ducky found, with the labels, what you changed, what you did not change and why.
10. Do not write code.
