---
description: Any time, when I want it. Write the follow-up ticket files for the follow-ups in the plan file, with the details, and link each follow-up to its file.
argument-hint: [ticket] [<ref of a follow-up, requirement or comment>]
---

Arguments: $ARGUMENTS
The first argument is the ticket number. It is optional: without it, find the ticket of the branch (rules.md rule 1, "Ticket number"). The second argument, if given, is the ref of one follow-up (`F`), or of the requirement (`R`), ticket comment (`CC`) or review comment (`GC`) that a follow-up comes from. Below, `<ticket>` is the ticket number and "the plan file" is `~/projects/ticket-flow-tickets/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them, rule 13 above all.
2. If the plan file has no `#follow-ups`, add it (rules.md rule 5, "Follow-up").
3. Find the follow-ups to write:
   - With an `F` ref: that follow-up block. If it has a `data-file`, show me its file and stop.
   - With an `R`, `CC` or `GC` ref: the follow-up block with that `data-source`. If there is none, ask me if the source moves to a separate ticket. If I agree, add a follow-up block for it (rules.md rule 5, "Follow-up").
   - Without a ref: each follow-up block without a `data-file`. If there is none, tell me and stop.
4. For each follow-up to write:
   a. Read its source and what it touches in the code. Base each claim on the code, the ticket or the comments, with `file:line` and the branch or commit that the lines are from (rules.md rule 13.5).
   b. Write the follow-up ticket file (rules.md rule 13, items 1 to 4): copy the follow-up template into `~/projects/ticket-flow-tickets/<ticket>/follow-ups/xxxxx-<short-name>.html`, replace `{{TICKET}}` with the ticket number and `{{FOLLOW_UP}}` with `xxxxx` (rules.md rule 13.1), and fill in the ticket box (the wanted behavior, not the implementation: rules.md rule 13.3), the links, the questions for the ticket owner and the text to paste. In "Came from", link the source comment, or the comments and answer that moved the requirement.
   c. Write the path of the file in `data-file` of the follow-up block (rules.md rule 13.7). Make its short description match the file.
5. Tell me the files, each with its questions for the ticket owner. The text to paste is in each file, with a Copy button. I create each ticket in the ticketing system and paste the text (rules.md rule 13.6).
6. When I tell you the number of a new ticket, finish rules.md rule 13.7: rename the file, write the number in `data-ticket` and the new path in `data-file`, and replace `xxxxx` in the file with the number. If the source is a review comment, tell me that `/tf-review-replies` writes the reply on its thread (rules.md rule 13.8).
