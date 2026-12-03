---
description: A3 (loop 1). Write the open questions for the ticket creator as one ClickUp comment.
argument-hint: [ticket]
---

Arguments: $ARGUMENTS
The first argument is the ticket number. It is optional: without it, find the ticket of the branch (rules.md rule 1, "Ticket number"). Below, `<ticket>` is the ticket number and "the plan file" is `~/ticket-flow/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them.
2. Find each question reply in `#clickup-replies` of the plan file that is not posted, not in a combined reply and not marked `data-needed="no"`. If there is none, tell me and stop.
3. Do the question review (rules.md rule 11.4). Use the ClickUp agent to read the tickets in `#dependencies` and make a short summary of each one. Give the plan reviewer the summary and the questions from step 2. Tell me the verdict of each question before you go on. Leave out of the next steps each question that I decide to drop.
4. Write all the questions that are still needed as one ClickUp comment: the questions numbered 1, 2, 3, each with its answers lettered a), b) and so on and its "Without an answer" line (rules.md rule 10.11). Use the reply rules (rules.md rule 10) and the short texts of the question review.
5. Show the comment to me as one copy-ready block.
6. Save it in `#clickup-replies` as a combined reply. Mark it `not yet posted`. Put the refs of its question replies in `data-contains`.
7. Wait until I tell you that I posted it. Then mark the combined reply and each of its question replies `posted`. Keep the numbers and letters of the posted comment in the question replies, so that `/tf-read-answers` can match an answer such as "2a" to its question.
8. Tell me to run `/tf-read-answers` when the answers are in ClickUp.
