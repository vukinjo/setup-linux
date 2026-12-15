---
description: A2 (loop 1). Advisory review of the requirements and the full plan by the plan reviewer.
argument-hint: [ticket]
---

Arguments: $ARGUMENTS
The first argument is the ticket number. It is optional: without it, find the ticket of the branch (rules.md rule 1, "Ticket number"). Below, `<ticket>` is the ticket number and "the plan file" is `~/projects/ticket-flow-tickets/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them.
2. Use the ticket agent. Read the tickets in `#dependencies` of the plan file. Make a short summary of each one.
3. Start the plan reviewer (rules.md rule 11.1). The scope is "requirements and full plan". Give it the summary from step 2.
4. When the agent returns, record its findings (rules.md rule 11.3).
5. Set the outcome of each comment that caused a change of a requirement or a question reply to `requirement` or `question`.
6. Rewrite `#explain` if a requirement or the plan changed.
7. Tell me the findings with their labels, the changes, the questions and the Notes. The next command is `/tf-ask` if there are unposted questions, otherwise `/tf-check-requirements`.
