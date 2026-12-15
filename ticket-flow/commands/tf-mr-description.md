---
description: I6 and I16 (loop 2). Write or update the MR description and the ticket comment for the first push in the plan file.
argument-hint: [ticket]
---

Arguments: $ARGUMENTS
The first argument is the ticket number. It is optional: without it, find the ticket of the branch (rules.md rule 1, "Ticket number"). Below, `<ticket>` is the ticket number and "the plan file" is `~/projects/ticket-flow-tickets/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them.
2. Do the gate check (rules.md rule 12.4).
3. Find the MR description block `#mr` in the plan file (rules.md rule 5, "MR description"). If the plan file has no `#mr`, stop and tell me. Do not write the block structure yourself.
4. Use the source code agent. Find the MR of the ticket branch. If it exists, write it in `#dependencies` and in `#mr-id`, for example `!2868` or `#412`. If it does not exist yet, keep `–`.
5. Write the text to paste in `.mr-text`. If `data-written` is `no`, replace the skeleton. If it is `yes`, change the text so that it matches the current changes, and tell me what changed, or that nothing changed. Keep the order and the wording conventions of the skeleton. Follow its "How to fill it in" list and the MR rules of the project file.
6. Get the content from the requirements, the plan in the plan file and the changes of the ticket branch, committed or not. Group the changes as the commit plan `~/projects/ticket-flow-tickets/<ticket>/commits/commit-plan.md` groups them.
7. Delete each section that has nothing to say, with its heading: do not leave a section that holds only a placeholder, "none" or "n/a". When a later run finds content for a deleted section, add it back in its place in the order of the skeleton. Tell me which sections you deleted or added back.
7a. Decide if the changes need steps by hand before or after the deploy (the "Pre-release steps, Post-release steps" item of "How to fill it in"). Look at the changes of the ticket branch: new or changed environment variables and config values, settings in other systems, commands, scripts and data changes that the deploy does not run.
   - If they do, write the steps in the release step sections of `.mr-text`, and the same steps in the `.mr-release` block after `.mr-text` (rules.md rule 5, "MR description"). Add the block if it does not exist.
   - If they do not, delete both release step sections and remove the `.mr-release` block with its `.mr-release-meta` line.
   - Tell me the steps, or that the changes need none. Tell me to paste the steps into the ticket when they are new or changed.
8. Set `data-written="yes"` on `#mr`.
9. Fill in `.mr-note`, the ticket comment for the first push, only before the first push. Keep its three lines. Write the MR link in the `MR:` line if the MR exists, otherwise keep the placeholder. Ask me who the reviewer is and write the name in the `Reviewer Assigned:` line. If I do not know yet, keep the placeholder. After the first push, change only a placeholder.
10. Obey rule 10 of the reply rules (rules.md rule 10).
