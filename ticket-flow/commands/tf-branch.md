---
description: I1 (loop 2). Create the local ticket branch.
argument-hint: [ticket]
---

Arguments: $ARGUMENTS
The first argument is the ticket number. It is optional: without it, find the ticket of the branch (rules.md rule 1, "Ticket number"). Below, `<ticket>` is the ticket number and "the plan file" is `~/projects/ticket-flow-tickets/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them.
2. Do the gate check (rules.md rule 12.4).
3. Choose the base branch: the base branch in `#dependencies` (the branch where `/tf-analyze` ran). If `#dependencies` shows that this ticket needs a dependency that is not merged, stop and ask me which base branch to use.
4. Run `git fetch`. Compare the local base branch with the remote base branch.
5. If the local base branch is behind, stop and tell me. I pull the changes. Continue when I tell you.
6. Make the branch name from the branch name pattern of the project file. Show it to me before you create the branch.
7. Create the ticket branch from the base branch (rules.md rule 2.5).
8. Replace the `Base branch` line at the start of `#dependencies` with the line `Ticket branch <code><branch></code> from <code><base branch></code>.` exactly in this form: "Ticket of the branch" (rules.md rule 1) finds the ticket by it.
