---
description: I5 (loop 2). Group the changes into small commits and write the commit plan and the commit script.
argument-hint: [ticket]
---

Arguments: $ARGUMENTS
The first argument is the ticket number. It is optional: without it, find the ticket of the branch (rules.md rule 1, "Ticket number"). Below, `<ticket>` is the ticket number and "the plan file" is `~/projects/ticket-flow-tickets/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md` and the project file (rules.md rule 1). Obey all rules in them.
2. Do the gate check (rules.md rule 12.4).
3. Do each item under "Before the MR" in the project file. If an item needs a value that you do not have, or an action that rules.md rule 2 forbids, ask me.
4. Group the uncommitted changes into small commits. Give each commit one purpose. Put each changed file into exactly one commit. Leave out the local files that the project file names.
5. Write a title for each commit with the commit title pattern of the project file. Do not put a ref or another internal ticket flow ID in a title (rules.md rule 5.17).
6. Show the groups and the titles to me. Wait for my approval.
7. Write the commit plan `~/projects/ticket-flow-tickets/<ticket>/commits/commit-plan.md`. For each commit, write its title, its purpose and the files that it stages.
8. Write the script `~/projects/ticket-flow-tickets/<ticket>/commits/commits.sh`. Start it with `#!/usr/bin/env bash`, then `set -euo pipefail`, then `cd` to the project folder of `#project-dir` (single-quoted, absolute), because the script is outside the repository. Use POSIX paths and single-quote paths and messages. For each commit, write the stage commands and the commit command with its title.
9. Do not put `git push` in the script.
10. Do not run the script. Do not run git commands that change the repository.
