---
description: A6 (loop 1, analysis only). After the gate is complete, split the plan into sub-tasks with their dependencies, and write the text of each sub-task for the person who builds it. Runs instead of loop 2 when other people build the ticket.
argument-hint: [ticket]
---

Arguments: $ARGUMENTS
The first argument is the ticket number. It is optional: without it, find the ticket of the branch (rules.md rule 1, "Ticket number"). Below, `<ticket>` is the ticket number and "the plan file" is `~/projects/ticket-flow-tickets/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them. Rule 16 controls this command.
2. Do the gate check (rules.md rule 12.4). Check that the session runs in the folder of `#project-dir` (rules.md rule 5.18).
3. If a step is not `open`, tell me which one and stop: loop 2 builds this ticket, not other people.
4. Note the sub-task texts that exist, so that step 10 can tell me what changed.
5. Read each step, its active plan updates, the requirements and the code that the steps name. Check each step against rules.md rule 16.1.
6. Split and move the steps that are not sub-tasks (rules.md rule 16.3). If a step can be split in more than one valid way, ask me which one.
7. Write `data-depends` on each step that depends on another step (rules.md rule 16.2). Remove a dependency that is no longer needed.
8. Write the `.subtask-text` of each sub-task (rules.md rule 16.4). Rewrite `#explain` so that it tells the current state.
9. Start the plan reviewer (rules.md rule 16.5). Record its findings.
   - If it finds a question for the ticket creator, tell me. The gate is open again. The next command is `/tf-ask`. Stop.
   - For each Blocker without a question, record the fix and start the narrow review (rules.md rule 11.5). If you change a step, a dependency or a sub-task text, do steps 6 to 8 for it. If a narrow review finds a Blocker again, tell me and stop.
10. Tell me:
    - the sub-tasks in an order that obeys the dependencies, each with its ref, its name and the sub-tasks it depends on,
    - the sub-tasks that can start now, in parallel,
    - when sub-task texts existed before (step 4): the texts that changed, are new or were removed,
    - that each sub-task text has a Copy button in its step card of the plan file. I create the sub-tasks in the ticketing system and paste the texts.
