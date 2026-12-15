---
description: I17 (loop 2). Write the replies on the review threads for the implemented fixes, the settled requirement conflicts and the follow-up tickets.
argument-hint: [ticket]
---

Arguments: $ARGUMENTS
The first argument is the ticket number. It is optional: without it, find the ticket of the branch (rules.md rule 1, "Ticket number"). Below, `<ticket>` is the ticket number and "the plan file" is `~/projects/ticket-flow-tickets/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them.
2. Do the gate check (rules.md rule 12.4).
3. Find each implemented plan update with `data-thread`. Do not use one if its comment has a reply that you wrote after the implementation.
4. For each one, write a confirmation reply on its comment (rules.md rule 10.8). If the plan update came from an answer, reply on the comment that the question was about. The answer gets no reply.
5. Find each review comment with the outcome `requirements` whose question for the ticket creator is answered and that has no reply yet. Write one reply on it: what the ticket now asks for and what was done, or why nothing changed. Do not name the ticket creator (rules.md rule 10.7).
5a. Find each review comment with the outcome `follow-up` that has no reply yet. If its follow-up ticket exists (a number in `data-ticket` of its follow-up block in `#follow-ups`), write one reply on it: the point moves to a separate ticket, with the link of that ticket (rules.md rule 13.8). If the follow-up ticket does not exist yet, write no reply and tell me which follow-ups wait for their ticket.
6. Do not reply to comments with the outcome `no change needed`. Do not reply in a resolved thread (rules.md rule 5.14).
7. Use the reply rules (rules.md rule 10). Before you show a reply, check it against rule 10.12: remove each word that the reader does not need, and each mark of generated text.
8. Show each reply to me as a copy-ready block. Label it with the thread title, the thread ID, the file and the line.
9. Save each reply in its thread section (rules.md rule 5.14). Mark it `not yet posted`.
10. Also show each other reply block in `#threads` that is not yet posted. Leave out reply blocks in a resolved thread.
