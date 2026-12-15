---
description: I10 (loop 2). Give each new review comment an outcome.
argument-hint: [ticket]
---

Arguments: $ARGUMENTS
The first argument is the ticket number. It is optional: without it, find the ticket of the branch (rules.md rule 1, "Ticket number"). Below, `<ticket>` is the ticket number and "the plan file" is `~/projects/ticket-flow-tickets/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them.
2. Find each review comment in `#threads` that is not mine and has no outcome.
3. For each one, first look for an answer. If it answers one of my question replies on its thread:
   a. Its outcome is `answer`. Do not make a new question (rules.md rule 6.5).
   b. Record the answer on the question reply. Mark the question reply `answered`.
   c. Find each plan update whose hold is that question reply. If the answer accepts the change, set the hold to `no`. If the answer turns the change down, mark the plan update `dropped`.
   d. If the answer asks for a change, add a plan update. Link it to the comment and the thread.
4. If it is not an answer, give it one outcome (rules.md rule 7.2):
   - `change`: add a plan update with the step number, the comment and the thread ID. If it needs a new step, add a step section with the next free number and the status `open`.
   - `ask reviewer`: write down the open point. `/tf-review-questions` writes its question reply.
   - `requirements`: quote the comment and the requirement, ticket text or ticket comment that it disagrees with. Write a question reply for the ticket creator in `#clickup-replies` (rules.md rule 6.4), in the question form of rules.md rule 10.11: the possible answers include the requirement as it is and the change that the review comment asks for. Set the requirement to `open`. Do not add a plan update yet: `/tf-read-answers` adds it when the answer comes.
   - `follow-up`: the comment asks for an improvement that the ticket does not need (rules.md rule 7.2). Do not add a plan update. After I agree, a follow-up block records it (step 8). `/tf-follow-up` writes the follow-up ticket file, and `/tf-review-replies` writes the reply once the ticket exists.
   - `no change needed`: do not reply.
5. Record the outcome on the comment itself. Do not record it on the thread.
6. If a comment has the outcome `requirements`, open the gate (rules.md rule 12.5) with `data-resume="/tf-review-questions <ticket>"`.
7. Do not write replies on the threads. Do not change code.
8. Show me the list by thread, in the order of `#threads`, with each thread's title and thread ID, and the outcome of each comment. For each comment with the outcome `follow-up`, ask me if I agree that it moves to a separate ticket. If I do, add a follow-up block for it to `#follow-ups` (rules.md rule 13), and tell me that `/tf-follow-up` writes its file. If I do not, give it another outcome.
9. The next command is `/tf-ask` if the gate is open, otherwise `/tf-review-questions` if a comment has the outcome `ask reviewer`, otherwise `/tf-review-check-plan`.
