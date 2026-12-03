---
description: Any time. Write a follow-up ticket for work that moves out of this ticket, from a requirement or a comment.
argument-hint: [ticket] [<ref of the requirement or comment>]
---

Arguments: $ARGUMENTS
The first argument is the ticket number. It is optional: without it, find the ticket of the branch (rules.md rule 1, "Ticket number"). The second argument, if given, is the ref of the requirement (`R`), ClickUp comment (`CC`) or review comment (`GC`) that the follow-up comes from. Below, `<ticket>` is the ticket number and "the plan file" is `~/ticket-flow/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them, rule 13 above all.
2. Find the source. If no ref is given, list the candidates and ask me which one: the requirements marked "Dropped:" that moved to later work and have no follow-up in `#dependencies`, and the review comments with the outcome `follow-up` that have none.
3. If `#dependencies` already holds a follow-up for this source, show me its file and stop.
4. Read the source and what it touches in the code. Base each claim on the code, the ticket or the comments, with `file:line` and the branch or commit that the lines are from (rules.md rule 13.5).
5. Write the follow-up ticket file (rules.md rule 13, items 1 to 4): copy the follow-up template into `~/ticket-flow/<ticket>/follow-ups/xxxxx-<short-name>.html`, replace `{{TICKET}}` with the ticket number and `{{FOLLOW_UP}}` with `xxxxx` (rules.md rule 13.1), and fill in the ticket box (the wanted behavior, not the implementation: rules.md rule 13.3), the links, the questions for the ticket owner and the text to paste. In "Came from", link the source comment, or the comments and answer that moved the requirement.
6. Record it in `#dependencies` with the status `not created yet` (rules.md rule 13.7).
7. Show me the text to paste as one copy-ready block, and the questions for the ticket owner. I create the ticket in ClickUp and paste the text (rules.md rule 13.6).
8. When I tell you the number of the new ticket, finish rules.md rule 13.7: rename the file, write the number and the link in `#dependencies`, and replace `xxxxx` in the file with the number. If the source is a review comment, tell me that `/tf-review-replies` writes the reply on its thread (rules.md rule 13.8).
