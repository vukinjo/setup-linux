---
description: I8 (loop 2). List the steps so that I can set their statuses, with the pushed ones proposed.
argument-hint: [ticket]
---

Arguments: $ARGUMENTS
The first argument is the ticket number. It is optional: without it, find the ticket of the branch (rules.md rule 1, "Ticket number"). Below, `<ticket>` is the ticket number and "the plan file" is `~/projects/ticket-flow-tickets/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them.
2. Run `git fetch`. Find the commits of the ticket branch that are on the remote ticket branch.
3. List each step of the plan file: the number, the name, the status, and `pushed` as the proposed status when its status is `implemented, not pushed` and its changes are in pushed commits.
4. Do not change anything. Wait for my instructions.
5. I tell you the status of each step, or that the proposal is right. Set exactly those statuses. Do not change other steps.
