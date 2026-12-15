---
description: A3 (loop 1). Write the open questions for the ticket creator as one ticket comment.
argument-hint: [ticket]
---

Arguments: $ARGUMENTS
The first argument is the ticket number. It is optional: without it, find the ticket of the branch (rules.md rule 1, "Ticket number"). Below, `<ticket>` is the ticket number and "the plan file" is `~/projects/ticket-flow-tickets/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them.
2. Find each question reply in `#clickup-replies` of the plan file that is not posted and not marked `data-needed="no"`. If there is none, tell me and stop.
3. Do the question review (rules.md rule 11.4). Use the ticket agent to read the tickets in `#dependencies` and make a short summary of each one. Give the plan reviewer the summary and the questions from step 2. Tell me the verdict of each question before you go on. For each question that I decide to drop, set `data-needed="no"`.
4. Rewrite the question replies that are still needed, so that together they are one ticket comment: number them 1, 2, 3 in their order in `#clickup-replies`, each with its answers lettered a), b) and so on and its "My preference" answer (rules.md rule 10.11). Use the reply rules (rules.md rule 10) and the short texts of the question review.
5. Tell me to copy the comment with the Copy button of "My ticket replies" in the plan file. The button copies the texts of these question replies, in their order, as one text.
6. Wait until I tell you that I posted it. Then mark each of these question replies `posted`, with the link to the comment in `data-url`. Keep the numbers and letters of the posted comment in the question replies, so that `/tf-read-answers` can match an answer such as "2a" to its question.
7. Tell me to run `/tf-read-answers` when the answers are in the ticketing system.
