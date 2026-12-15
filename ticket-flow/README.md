# Ticket flow

The ticket flow takes a ticket from the first read to the merged MR, with Claude Code. The ticketing system is
ClickUp. Each step is one slash command. Claude analyzes, plans, implements and writes texts. You post every text, run the commit
script and push. All rules are in [rules.md](rules.md); this file lists the loops and their steps.

The flow has two loops:

1. **Loop 1, requirements.** Read the ticket, analyze it, ask the open questions in the ticketing system and read the
   answers, until the requirements are complete. It ends at the **requirements gate**: Claude checks that
   nothing is open, and you confirm.
2. **Loop 2, implementation.** Build the plan step by step, open the MR, then act on the review comments
   in GitHub or GitLab, round after round, until the MR is merged. It can only start when the gate is
   complete.

When other people build the ticket, **A6 `/tf-subtasks`** runs instead of loop 2. It is analysis only: it
splits the plan into sub-tasks with their dependencies and writes the text of each sub-task. Each sub-task
is built by one person, on its own branch and MR.

If the ticket changes, or a review comment disagrees with the requirements, the gate opens again: loop 2
pauses, loop 1 settles the point, and loop 2 continues where it stopped.

```mermaid
flowchart TD
  subgraph L1["Loop 1: requirements (ticketing system)"]
    A1["A1 Read and analyze<br>/tf-analyze"] --> A2["A2 Advisory review<br>/tf-check-plan"]
    A2 --> A3["A3 Questions to post<br>/tf-ask · you post"]
    A3 --> A4["A4 Read the answers<br>/tf-read-answers"]
    A4 -- "new questions" --> A3
    A4 --> A5{"A5 Requirements complete?<br>/tf-check-requirements · you confirm"}
    A5 -- "something open" --> A3
  end
  A5 == "gate complete" ==> I1
  A5 == "gate complete, other people build it" ==> A6["A6 Sub-tasks, analysis only<br>/tf-subtasks"]
  A6 -- "question for the ticket creator" --> A3
  subgraph L2["Loop 2: implementation (GitHub or GitLab)"]
    I1["I1 Branch<br>/tf-branch"] --> I2["I2 Rubber ducky<br>/tf-check-step step"]
    I2 --> I3["I3 Implement<br>/tf-implement step"]
    I3 -- "next step" --> I2
    I3 -- "last step" --> I4["I4 Code review"] --> I5["I5 Commits<br>/tf-commit-plan"] --> I6["I6 MR description<br>/tf-mr-description"]
    I6 --> I7["I7 Commit, push, open MR · you"] --> I8["I8 Statuses<br>/tf-set-statuses"]
    I8 --> I9["I9 Read the review<br>/tf-review-read"] --> I10["I10 Triage<br>/tf-review-triage"]
    I10 --> I11["I11 Ask the reviewer<br>/tf-review-questions"] --> I12["I12 Advisory review<br>/tf-review-check-plan"]
    I12 --> I13["I13 Rubber ducky<br>/tf-review-check-fixes"] --> I14["I14 Implement + I15 code review<br>/tf-review-implement"]
    I14 --> I16["I16 MR description<br>/tf-mr-description"] --> I17["I17 Replies<br>/tf-review-replies"] --> I18["I18 Follow-up commit<br>/tf-review-commit"]
    I18 --> I19["I19 Post, commit, push · you"] -- "next review round" --> I9
  end
  I9 -. "Ticket changed: A4 first" .-> A4
  I10 -. "comment disagrees with the requirements" .-> A3
```

## Before you start

- Install the `ticket-flow` item of `setup.sh`. It needs `claude-config`, which installs the agents that
  the flow uses: `clickup`, `github` or `gitlab`, `plan-reviewer` and `rubber-ducky`.
- Set `CLICKUP_TOKEN` and `GITHUB_TOKEN` or `GITLAB_TOKEN` (and `GITLAB_URL` if your GitLab is not
  gitlab.com) in `~/.config/secrets.env`.
- Start Claude Code in the project. The first `/tf-analyze` in a project makes the project file
  `.claude/ticket-flow-project-settings.md`: the source code system and repository, the branch and commit
  patterns, how to run the tests, the related sources and the code rules of the project. It fills in what git and the
  repository tell, and asks you for the rest. Commit it, so that the project team shares it. The related
  sources are other projects, files and git repositories that the analysis reads but never changes, for
  example a client of an API of the project. Local paths are absolute: each teammate edits them for their
  host. A repository URL is cloned once into `/tmp/ticket-flow-sources/`, and every ticket reuses that clone. The flow gets your usernames from your tokens.

## Loop 1: requirements

`<ticket>` is the ticket ID, for example `86c1abcd`. The loop 1 steps are numbered A1–A5, so that
they are not confused with the requirement refs `R1`, `R2` of the plan file.

You can leave out `<ticket>` in every command except `/tf-analyze`, for example `/tf-implement 2`. Then
Claude finds the ticket from the current branch: it looks for the plan file whose `#dependencies` names
the branch (`/tf-branch` writes it there). If there is none, it reads the ticket ID from the branch name
with the branch name pattern of the project file. If it finds no ticket or more than one, it asks you.
Before `/tf-branch`, in loop 1, you are on the base branch, so give the ticket number. Run `/tf-analyze`
on the branch that the ticket branch must start from: it records that branch as the base branch of the ticket.

Outside the `/tf-` commands, in a project with `.claude/ticket-flow-project-settings.md`, Claude also finds the ticket of
the current branch at the start of a task (the global `CLAUDE.md` tells it to). Then it reads the
requirements and the plan of the ticket before it changes code. If it finds no ticket, it continues
without one and does not ask.

| Step | Command | Who | What happens |
|---|---|---|---|
| A1 Read and analyze | `/tf-analyze <ticket>` | Claude | Reads the ticket, all comments, the attachments (images and files) and the dependent tickets with their branches and MRs, the branches, MRs and PRs that the ticket links to, and saves the read in a new plan file. Then analyzes from that file: the requirements, and the plan steps checked against the code. Each unclear point becomes a question. Makes the project file on the first run. If a session ends during the analysis, run it again: it continues from the saved read. |
| A2 Advisory review | `/tf-check-plan <ticket>` | `plan-reviewer` | Checks the requirements and the plan with no context from your session. Gaps become changes or questions. |
| A3 Questions to post | `/tf-ask <ticket>` | Claude, then you | `plan-reviewer` checks each question. Claude numbers the questions that are still needed as one ticket comment. You copy it with the Copy button of "My ticket replies" and post it. |
| A4 Read the answers | `/tf-read-answers <ticket>` | Claude | Reads the ticket again, records the answers and changes, and updates the requirements and the plan. New questions go back to A3. When an answer moves part of the ticket to later work, it offers a follow-up ticket. |
| A5 Requirements complete? | `/tf-check-requirements <ticket>` | Claude, then you | Checks that nothing is open: every change and criterion covered, no open question, no deciding assumption, no open Blocker from `plan-reviewer` (a Blocker without a question is fixed and closed by a narrow review). You confirm, and the gate is complete. When only posted questions wait for answers, you can continue with their default answers: loop 1 is then "Completed with default assumptions", and a later answer that differs opens the gate again. |
| A6 Sub-tasks (analysis only) | `/tf-subtasks <ticket>` | Claude, `plan-reviewer`, then you | Instead of loop 2, when other people build the ticket. Splits the plan into sub-tasks: each one can be built, tested and merged alone, on its own branch and MR, after the sub-tasks that it depends on are merged. Sets the dependencies and writes the text of each sub-task (its change, acceptance criteria and tests) with a Copy button in its step card. `plan-reviewer` checks the split until no Blocker is left; a question for the ticket creator goes back to A3. You create the sub-tasks in the ticketing system and paste the texts. After a requirement changes, run it again: it tells you which texts changed. |

## Loop 2: implementation

Each command of loop 2 first checks the gate, and stops if it is open (except `/tf-review-read`,
`/tf-review-triage`, `/tf-set-statuses` and `/tf-set-status`). `<step>` is a step number of the plan.

| Step | Command | Who | What happens |
|---|---|---|---|
| I1 Branch | `/tf-branch <ticket>` | Claude | Checks that the base branch is up to date (you pull if not) and creates the ticket branch. |
| I2 Rubber ducky | `/tf-check-step <ticket> <step>` | `rubber-ducky` | Claude writes the planned changes of one step. The Rubber ducky checks them in the code before any code is written. |
| I3 Implement | `/tf-implement <ticket> <step>` | Claude | Implements the step and runs the tests until they pass. Then I2 for the next step. After the last step, the code review starts. |
| I4 Code review | `/tf-code-review <ticket>` | Claude | Runs `/code-review` on the ticket branch and fixes the findings. Starts by itself after I3. |
| I5 Commits | `/tf-commit-plan <ticket>` | Claude, then you | Does the "Before the MR" work of the project file, groups the changes into commits and writes `commits.sh`. You approve the groups. |
| I6 MR description | `/tf-mr-description <ticket>` | Claude | Writes the MR description and the ticket comment for the first push. Finds the MR once it exists. |
| I7 Commit and push | none | You | Run `commits.sh`, push, open the MR, paste the description and post the ticket comment. |
| I8 Statuses | `/tf-set-statuses <ticket>` | You | Claude lists the steps and proposes `pushed` for the pushed ones. You confirm. |
| I9 Read the review | `/tf-review-read <ticket>` | Claude | Reads the new review comments on GitHub or GitLab into their threads. Checks the ticket: a change pauses loop 2 until A4 has processed it; A4 opens the gate only if a requirement changed. |
| I10 Triage | `/tf-review-triage <ticket>` | Claude | Gives each review comment an outcome: `answer`, `change`, `ask reviewer`, `requirements` (opens the gate, then A3), `follow-up` (an improvement for a separate ticket, after you agree) or `no change needed`. |
| I11 Ask the reviewer | `/tf-review-questions <ticket>` | Claude, then you | Writes the questions for the reviewer, checked by `plan-reviewer`. You post them. |
| I12 Advisory review | `/tf-review-check-plan <ticket>` | `plan-reviewer` | Checks the steps that the review changed. |
| I13 Rubber ducky | `/tf-review-check-fixes <ticket>` | `rubber-ducky` | Checks the planned review fixes in the code. |
| I14, I15 Implement and review | `/tf-review-implement <ticket>` | Claude | Implements the fixes with the test loop, then the code review starts (`/tf-review-code-review` runs it again). |
| I16 MR description | `/tf-mr-description <ticket>` | Claude | Updates the MR description if the fixes change it. |
| I17 Replies | `/tf-review-replies <ticket>` | Claude | Writes a confirmation reply for each fix and a reply for each settled requirement conflict. |
| I18 Follow-up commit | `/tf-review-commit <ticket>` | Claude | Writes the message of the one commit of the round. |
| I19 Post, commit, push | none | You | Post the replies, commit, push. The next review comments start the next round at I9. |

The flow ends when `/tf-review-read` finds the MR merged or closed.

## Any time

| Command | What happens |
|---|---|
| `/tf-follow-up <ticket> [<ref>]` | Run it when you want the follow-up tickets in detail. `/tf-read-answers` and `/tf-review-triage` list each agreed follow-up in the Follow-ups box with a short description: a requirement that the ticket owner moved to later work, or a review comment with the outcome `follow-up`. This command writes the file of each listed follow-up and links the follow-up to it. You create the ticket in the ticketing system and paste the text; when you give its number, `/tf-review-replies` answers the review thread with its link. |
| `/tf-set-status <ticket> <step> <status>` | Sets the status of one step. |

## Files

| File | What it is |
|---|---|
| `~/.claude/commands/tf-*.md` | The 24 commands. |
| `~/.claude/ticket-flow/rules.md` | All rules. Each command reads it first. |
| `~/.claude/ticket-flow/plan-template.html`, `follow-up-template.html` | The templates of the plan file and of a follow-up ticket. A plan file holds only the ticket content. Open it in a browser to see the gate and what needs you. |
| `~/.claude/ticket-flow/plan-view.css`, `plan-view.js` | The view of a plan file: its style and the script that builds the page. `/tf-analyze` copies them into each new ticket folder, so a ticket folder is self-contained. A change here changes only the plan files made after it. |
| `~/.claude/ticket-flow/check-plan.js` | Checks a plan file against `rules.md` rule 5. A hook in `~/.claude/settings.json` runs it after each edit of a plan file; `bun ~/.claude/ticket-flow/check-plan.js <plan.html>` runs it by hand. Its tests: `bun test tests/check-plan` in this repository. |
| `~/.claude/ticket-flow/flow-map.html` | The flow as a metro map: the two loops, the gate, every step with what it reads and writes, and the states. Open it in a browser. |
| `ticket-flow/examples/plan-example.html` (in this repository only) | An example plan file: a made-up ticket after both loops and one review round, with the MR waiting for review. Open it in a browser from the repository. |
| `ticket-flow/examples/follow-ups/86c1ffff-email-missing-address.html` (in this repository only) | An example follow-up ticket of that plan file: the email to the customer, which the ticket owner moved to later work. It describes the wanted behavior, not the implementation. |
| `~/.claude/ticket-flow/project-template.md` | The template of the project file. |
| `<project>/.claude/ticket-flow-project-settings.md` | The project file. Commit it. Edit it to change the values of a project. If it is missing, the next `/tf-analyze` makes it. |
| `~/projects/ticket-flow-tickets/<ticket>/` | The files of one ticket: `plan.html` with its `plan-view.css` and `plan-view.js`, `attachments/`, `commits/` and `follow-ups/`. |

The ticket files are in `~/projects/ticket-flow-tickets`, outside every repository: deleting `.claude`,
`git clean -fdx` or a new clone of the project does not touch them. A ticket ID is unique, so the tickets of
all projects share the folder. Each plan file records its project folder, and the commands stop when they
run in another folder.

## What keeps it safe

- Claude never commits, pushes or checks out: `rules.md` rule 2 forbids it, and the deny list of
  `~/.claude/settings.json` blocks `git commit`, `git push` and `git checkout`.
- The `clickup`, `github` and `gitlab` agents can only read. Their hooks block every other command.
- Every text for the ticketing system, GitHub or GitLab is saved in the plan file with a Copy button. You post it.
- Loop 2 cannot start, and pauses, while the requirements gate is open.

To change the flow, edit the files in `ticket-flow/` of the setup-linux repository and run
`bash setup.sh --install`. It replaces the changed files in `~/.claude` and keeps no `.bak` copy.
