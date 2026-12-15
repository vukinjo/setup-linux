---
description: A1 (loop 1). Read a new ticket, save the read in a new plan file, then analyze it into requirements and a plan. Makes the project file on the first run in a project.
argument-hint: <ticket>
---

Arguments: $ARGUMENTS
The first argument is the ticket number. Below, `<ticket>` is the ticket number and "the plan file" is `~/projects/ticket-flow-tickets/<ticket>/plan.html`.

1. Read `{{CLAUDE_HOME}}/ticket-flow/rules.md`. Obey all rules in it.
2. If the project file `.claude/ticket-flow-project-settings.md` does not exist, make it:
   a. Copy the project template (rules.md rule 1) to it.
   b. Fill in what the repository tells: the source code system and the repository from `git remote get-url origin`, the branch name pattern from the recent remote branches, the commit title pattern from `git log`, and the test and format commands from the project scripts and docs. Ask me for the related sources: other projects, files and git repositories that the analysis must read, for example a client of an API of this project. Write each one with its absolute local path, its repository URL and branch, or both.
   c. Show me the values. Ask me for each value that you could not find, and to confirm the values that you found. Write my answers into the file.
   d. Tell me to commit the file, so that the project team shares it. Each teammate edits the local paths of the related sources for their host.
3. Read the project file. Obey its rules.
4. If the plan file exists:
   - If its `#project-dir` names another folder than the one where the session runs, tell me that folder and stop (rules.md rule 5.18).
   - If `#requirements` holds a requirement, the analysis is done. Tell me to run `/tf-read-answers` to read the ticket again, and stop.
   - If not, an earlier run saved the read but did not finish the analysis. Tell me the ticket read time in Last sync. Continue with step 9. Do not read the ticket again.

**Read the ticket and save the read**

5. Use the ticket agent. Read ticket `<ticket>`: the intro, the ordered list of changes, the acceptance criteria, the status, the ticket ID and the last-updated time of the description. Read all comments, also the threaded replies: for each comment, the comment ID, the author, the created time, the last-updated time and the text; for each reply, also the ID of the comment it replies to. Find each ticket that this ticket mentions or depends on, and its status.
6. Use the source code agent. Find the branches whose name contains the number of this ticket or of those tickets, and their MRs. Get the state of each MR. Also read each branch, MR or PR that the description, a comment or an attachment links to: its state, and its changes compared with the base branch. The analysis uses them as information for the plan, not as a source of requirements.
7. Create the ticket folder `~/projects/ticket-flow-tickets/<ticket>/` (with `~/projects/ticket-flow-tickets` itself) if it does not exist. Copy the plan template (rules.md rule 1) to the plan file. Copy `{{CLAUDE_HOME}}/ticket-flow/plan-view.css` and `plan-view.js` into the ticket folder (rules.md rule 5.20). Replace `{{TICKET}}` with the ticket number and `{{TICKET_URL}}` with the ticket link (rules.md rule 1).
8. Save the read in the plan file before you analyze it:
   a. The ticket description as read in `#description` and its last-updated time in Last sync. The read times (rules.md rule 5.7): the `Read at` time of the ticket agent in `#desc-read` and `#clickup-read`, the `Read at` time of the source code agent in `#source-read`.
   b. Each comment and reply in `#clickup-comments` (rules.md rule 5.6), with the ticket read time in `data-read`, without an outcome yet.
   c. `#dependencies`: first the line `Base branch <code><branch></code>.`, where `<branch>` is what `git branch --show-current` prints now: the base branch of the ticket is the branch where `/tf-analyze` runs. If it prints nothing (a detached HEAD), ask me for the base branch. Then each ticket, its relation, its status, its branch, its MR state and its read time. Each linked branch, MR or PR of step 6 that belongs to no related ticket gets a `linked` row (rules.md rule 5, "Plan file blocks").
   d. The project: the absolute path of the project folder (the folder where the session runs) in `#project-dir` and the repository in `#repo` (rules.md rule 5.18).
   e. The gate event "Loop 1 started" with the state `open`. Keep the gate `open`.
   f. The attachments of the ticket and of the MR of the ticket branch: download them, read each file and list them with what they tell in `#attachments` (rules.md rule 5.21).

   Tell me in a few lines what you read: the number of changes, criteria, comments, attachments and dependencies.

**Analyze from the plan file**

9. Work only from the read saved in the plan file, not from this conversation, so that a new session gives the same result. The read includes the files in the attachments folder: open a file again when its "As read" text does not answer a question of the analysis.
10. Write the requirements in `#requirements` (rules.md rule 5, "Requirement"): one requirement for each item of the change list, each acceptance criterion, each ticket comment and each ticket attachment that adds or changes what the ticket asks for (for example a flow or a screen in an image). Put items that ask for the same thing into one requirement. Apply the conflict rules (rules.md rule 6). Set a requirement to `open` when it is not clear enough to build.
11. Write the plan in `#plan`. Use the step markup of rules.md rule 5 ("Plan file blocks").
    a. Make one step for each requested change. Put related changes into one step. Cite the requirements of each step.
    b. Plan for the smallest impact (rules.md rule 3).
    c. Before you write a step, do the research of rules.md rule 15: trace each setting to the code that reads it, find every reader of an old value, list every environment block, and mark each claim as checked or assumed.
    d. Turn each assumption that decides the design into a plan question, a question for the ticket creator, or read the code until it is checked.
    e. For each step, write: the requirements, the change numbers, the acceptance criteria, the files to change, the existing code to use, what was checked and what is assumed, and the tests. For each test, tell what it proves. Keep only the tests that meet all four criteria of rules.md rule 14 (test value).
    f. Give each step the status `open` and an empty Implementation details part.
12. For each requirement that is `open` and each conflict, write a question reply for the ticket creator in `#clickup-replies`, in the question form of rules.md rule 10.11. Mark it `not yet posted`.
13. Give each ticket comment that is not mine an outcome (rules.md rule 7.1).
14. Write the problem in simple terms in `#explain` (rules.md rule 5, "Problem in simple terms").
15. Tell me the requirements and the plan in short form, the open questions and the assumptions that are still open. The next command is `/tf-check-plan`.
