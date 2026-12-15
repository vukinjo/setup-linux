---
description: I18 (loop 2). Write the message for the one follow-up commit of the review round.
argument-hint: [ticket]
---

Arguments: $ARGUMENTS
The first argument is the ticket number. It is optional: without it, find the ticket of the branch (rules.md rule 1, "Ticket number"). Below, `<ticket>` is the ticket number and "the plan file" is `~/projects/ticket-flow-tickets/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them.
2. Do the gate check (rules.md rule 12.4).
3. Read the uncommitted changes (`git diff` and `git status`).
4. If there are no changes, tell me. Then stop. There is no commit in this round.
5. All uncommitted changes go into one commit. Write its message with the commit title pattern of the project file. Tell only what is in the uncommitted changes.
6. Use the plan updates in the plan file to name the changes. Do not include a plan update whose change is not in the uncommitted changes. Do not write a ref or another internal ticket flow ID (rules.md rule 5.17).
7. Show me the commit message in one code block, the plan updates that the commit contains and the files that it changes. Do not write them to a file.
8. I stage, commit and push. Do not run git commands that change the repository.
