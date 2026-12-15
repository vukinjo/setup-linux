---
description: I12 (loop 2). Advisory review of the steps that the review comments changed.
argument-hint: [ticket]
---

Arguments: $ARGUMENTS
The first argument is the ticket number. It is optional: without it, find the ticket of the branch (rules.md rule 1, "Ticket number"). Below, `<ticket>` is the ticket number and "the plan file" is `~/projects/ticket-flow-tickets/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them.
2. Do the gate check (rules.md rule 12.4).
3. Use the ticket agent. Read the tickets in `#dependencies`. Make a short summary of each one.
4. Find the steps that have active plan updates that are not implemented. If there are none, tell me and stop.
5. Start the plan reviewer (rules.md rule 11.1). The scope is those steps and plan updates. Give it the summary from step 3.
6. When the agent returns, record its findings (rules.md rule 11.3). A question for the ticket creator opens the gate.
7. Do not make a question that rules.md rule 6.6 exempts.
8. Tell me the findings with their labels, the plan updates, the questions and the holds. The next command is `/tf-review-check-fixes`, or `/tf-ask` if the gate is open.
