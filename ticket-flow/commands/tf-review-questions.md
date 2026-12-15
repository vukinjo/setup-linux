---
description: I11 (loop 2). Write the question replies for the review comments that need the reviewer's answer.
argument-hint: [ticket]
---

Arguments: $ARGUMENTS
The first argument is the ticket number. It is optional: without it, find the ticket of the branch (rules.md rule 1, "Ticket number"). Below, `<ticket>` is the ticket number and "the plan file" is `~/projects/ticket-flow-tickets/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them.
2. Do the gate check (rules.md rule 12.4).
3. Find each review comment with the outcome `ask reviewer` and no question reply. Leave out comments in a resolved thread (rules.md rule 5.14), and tell me about them. If there is none, tell me and stop. The next command is `/tf-review-check-plan`.
4. For each one, write a question reply in the question form of rules.md rule 10.11: the open point as a numbered question, its possible answers with letters with what each changes, and the "My preference" mark on the answer that the plan uses if nobody answers. Leave the decision open. Use the reply rules (rules.md rule 10).
5. Do the question review (rules.md rule 11.4). Use the ticket agent to read the tickets in `#dependencies` and make a short summary of each one. Give the plan reviewer the summary and the question replies from step 4. Tell me the verdict of each question before you go on. Leave out of the next steps each question that I decide to drop. Use the short texts that the review gives (rules.md rule 10.12).
6. Show each question reply to me as a copy-ready block. Label it with the thread title, the thread ID, the file and the line.
7. Save each question reply in its thread section (rules.md rule 5.14). Mark it `not yet posted` and `not answered`.
8. Wait until I tell you that I posted them. Then mark each one `posted`. The answers come back through `/tf-review-read`.
