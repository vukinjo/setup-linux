---
description: Set the status of one step.
argument-hint: [ticket] <step> <status>
---

Arguments: $ARGUMENTS
The first argument is the ticket number. It is optional: without it, find the ticket of the branch (rules.md rule 1, "Ticket number"). The second argument is the step number. Below, `<ticket>` is the ticket number, `<step>` is the step number and "the plan file" is `~/projects/ticket-flow-tickets/<ticket>/plan.html`. The third argument is the new status: `open`, `implemented, not pushed` or `pushed`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them.
2. Set the status of step `<step>` in the plan file to the new status.
3. Do not change other steps.
