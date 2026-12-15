---
description: I3 (loop 2). Implement one step with the test loop.
argument-hint: [ticket] <step>
---

Arguments: $ARGUMENTS
The first argument is the ticket number. It is optional: without it, find the ticket of the branch (rules.md rule 1, "Ticket number"). The second argument is the step number. Below, `<ticket>` is the ticket number, `<step>` is the step number and "the plan file" is `~/projects/ticket-flow-tickets/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them.
2. Do the gate check (rules.md rule 12.4).
3. Read the latest Implementation details entry of step `<step>` in the plan file.
4. Find the work that is not done:
   - If the status of the step is `open`, do the full step.
   - If not, do only its active plan updates that are not implemented.
5. Implement the work. Obey the change scope (rules.md rule 3) and the code rules of the project file.
6. Do the test loop (rules.md rule 8). Run the tests of this step and of all other implemented steps.
7. When all tests pass:
   a. Set the status of step `<step>` to `implemented, not pushed`.
   b. Mark each plan update that you implemented as implemented.
   c. Do not change the status of other steps.
8. Tell me the test result.
9. Look at all steps and plan updates. If no step is `open`, no active plan update is unimplemented and all tests pass, do the code review procedure (rules.md rule 9). The scope is all code changes of the ticket: the ticket branch compared with its base branch, committed or not. If not, tell me the next step to run `/tf-check-step` for.
