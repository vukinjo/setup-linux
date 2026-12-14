# Ticket flow: project settings

<!--
  The values of this project for the ticket flow ({{CLAUDE_HOME}}/ticket-flow/rules.md, rule 1).
  /tf-analyze copies this template to .claude/ticket-flow-project-settings.md in the project root and fills it in. Each /tf- command reads it.
  Edit the values here. Write "none" where a part does not apply. Do not remove a heading.
  The file holds no personal values: commit it, so that the project team shares it. The flow gets your usernames from your tokens.
-->

## Source code

| Setting | Value |
|---|---|
| Source code system | `<github or gitlab>` |
| Repository | `<owner/repo on GitHub, group/subgroup/project on GitLab, as in the URL of the repository>` |

## Git

| Setting | Value |
|---|---|
| Branch name | `<pattern, for example feature/y{yy}/cw{week}/{ticket}-{snake_case_title}>` |
| Commit title | `<pattern, for example FEAT: [{ticket}] {imperative sentence} or FIX: [{ticket}] {imperative sentence}>` |

Local files that never go into a commit: `<for example .idea/, docker-compose.override.yml>`, or none.

## Tests and tools

- Run the tests of one file: `<command>`
- Run all tests of the ticket: `<command, or "run each test file of the ticket">`
- Format the changed files: `<command>`, or none.
- Other: `<for example: clear a cache after a schema change>`, or none.

## Code rules

The rules of this project that the change scope adds (rules.md rule 3.6). For example: "Business logic goes into a service class with non-static methods, not into a model or a DTO." Or none.

- none

## MR description

Rules for the MR description that the skeleton of the plan template does not give. For example: a link to the changelog, the maximum length, sections to leave out. Or none.

- none

## Before the MR

Work that `/tf-commit-plan` does or asks for before it groups the commits. For example: "Generate the changelog with `php artisan make:changelog` and add the file to the commits." Or none.

- none

## Notes

Links to the convention notes of this project, or none.

- none
