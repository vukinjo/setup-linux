# setup-linux

Set up an Ubuntu development machine with one script. The script works on WSL 2 and on native Linux.
It installs the development tools, and it copies a global Claude Code configuration to `~/.claude`.

To see each step and the tools that it installs, run the script without an option:

```bash
bash install.sh
```

## Before you start

- Use Ubuntu. The script was written for Ubuntu 26.04.
- Use your normal user account. The account must have `sudo` access.
- Do not run the script with `sudo`. The script asks for your password one time, for the `apt` steps.

## Set up a new machine

1. Clone the repository:

   ```bash
   git clone https://github.com/vukinjo/setup-linux.git ~/projects/setup-linux
   ```

2. Run the script:

   ```bash
   bash ~/projects/setup-linux/install.sh --install
   ```

3. Read the summary at the end of the output. The summary shows the result of each step: `ok`,
   `FAILED`, or `skipped`. If a step fails, the script continues with the other steps. It skips only
   the steps that need the failed step.

4. Open a new terminal, or run `source ~/.bashrc`.

The script writes all output to a log file, `/tmp/setup-linux-<user>/install-<date>-<time>.log`. The
summary shows the path. The log files stay until the machine or WSL restarts. If a step fails, look for
the cause in the log file. Then run the script again. The script skips the tools that are installed.

## Add the tokens for the Claude Code agents

The `github`, `gitlab` and `clickup` agents read data from these services. Each agent needs a token.

1. Open `~/.config/secrets.env`. The script makes this file. Only your user can read it.
2. For each service that you use, remove `# ` at the start of the line, and set the token:

   | Variable | Value |
   | --- | --- |
   | `GITHUB_TOKEN` | A fine-grained GitHub token with read-only access |
   | `GITLAB_TOKEN` | A GitLab token with the `read_api` scope only |
   | `GITLAB_URL` | The address of your GitLab instance. Set it only if it is not `https://gitlab.com`. |
   | `CLICKUP_TOKEN` | Your ClickUp API token |
   | `CLICKUP_TEAM_ID` | Optional. Set it only if you use custom task IDs, for example `ABC-123`. |

3. Open a new terminal.

The script never changes `~/.config/secrets.env` after it makes the file.

## Turn on mirrored networking (WSL only)

With mirrored networking, ports work on `localhost` in both directions. For example, Windows can open
`localhost:5432` for a container that you start with `podman run -p 5432:5432`.

1. Find the PowerShell command in the `wsl-networking` step of the script output. The step shows
   the command only when WSL does not use mirrored networking.
2. Run the command in Windows PowerShell. The command changes `%UserProfile%\.wslconfig` and keeps
   your other settings.
3. Run `wsl --shutdown` in PowerShell. This command closes all WSL windows.
4. Open WSL again.

## Update the tools

```bash
bash ~/projects/setup-linux/install.sh --update
```

The `--update` option installs the tools that are missing. It also updates the tools that are
installed: the `apt` packages, fnm, Node, bun, uv, Rust, SDKMAN, Java, Claude Code and the Claude Code
plugins.

The update keeps only the default Node version and removes the other Node versions. If a project
needs an older Node version, run `fnm use` in that project. fnm installs the version again.

To use the updated Claude Code plugins, restart Claude Code.

## Change the Claude Code configuration

The `claude/` folder contains the files that the script copies to `~/.claude`:

| Path | Contents |
| --- | --- |
| `claude/CLAUDE.md` | Global rules for every project |
| `claude/rules/` | Rules that load only for matching files, for example tests and Markdown files |
| `claude/agents/` | Subagents: `github`, `gitlab`, `clickup`, `rubber-ducky` and `plan-reviewer` |
| `claude/bin/` | The read-only API clients that the service agents run |
| `claude/hooks/` | The hooks that limit the commands of the agents, and their self-checks |
| `claude/settings.json` | Global settings: model, plugins and blocked commands |

To change the configuration:

1. Edit the file in `claude/`. Do not edit the copy in `~/.claude`. The next run replaces it.
2. Run `bash install.sh --install`.

If a file in `~/.claude` is different from the file in `claude/`, the script saves the old file as
`<file>.bak` before it copies the new file.

## Add a step to the script

1. In `install.sh`, add a function with the name `step_<name>`. The function stops at the first
   command that fails.
2. In `main()`, add a `run_step` line. Put the steps that need `sudo` before the `sudo -k` line:

   ```bash
   run_step <name>  step_<name>  <step that it needs>
   ```

3. In `usage()`, add a line that describes the step.
4. Run `bash install.sh` to make sure that the new step is in the list.

To install other Java versions, change `JAVA_VERSIONS` in the settings at the top of `install.sh`.
The first version becomes the default.
`JAVA_HOME` points to the default version, and `JAVA_HOME_<version>` (for example `JAVA_HOME_27`)
points to each version.
