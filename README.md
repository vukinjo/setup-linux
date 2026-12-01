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

4. On WSL, restart WSL to use the new WSL settings. See [WSL settings](#wsl-settings).
5. Open a new terminal, or run `source ~/.bashrc`.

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

## WSL settings

The `wsl-settings` step changes `/etc/wsl.conf`. It keeps your other settings:

| Setting | Effect |
| --- | --- |
| `systemd=true` in `[boot]` | Turns on systemd. The Podman socket needs it. |
| `appendWindowsPath=false` in `[interop]` | WSL does not add all Windows `PATH` folders to Linux. With all of them, each command that is not found and each tab completion takes longer, about 0.1 seconds for each try. |

The step adds back only the Windows folders that you use: `System32`, `Windows`, PowerShell and VS
Code Insiders. So `explorer.exe`, `cmd.exe`, `powershell.exe` and `code` continue to work. The step
writes these folders to `~/.config/setup-linux/env.d/wsl.sh`. To use another Windows program, run it
with its full path, for example `/mnt/c/Program\ Files/...`.

WSL reads `/etc/wsl.conf` only when it starts. After the step changes the file, restart WSL:

1. Run `wsl --shutdown` in Windows PowerShell. This command closes all WSL windows.
2. Open WSL again.
3. Run the script again. Now the `podman` step can turn on the Podman socket.

The step also installs `wsl-open` in `~/.local/bin`. `wsl-open <link or file>` opens the link or
file with the Windows program for it, for example the browser. The shell settings set
`BROWSER=wsl-open`, so command-line tools that open a browser open the browser of Windows.

## Turn on mirrored networking (WSL only)

With mirrored networking, ports work on `localhost` in both directions. For example, Windows can open
`localhost:5432` for a container that you start with `podman run -p 5432:5432`.

1. Find the PowerShell command in the `wsl-networking` step of the script output. The step shows
   the command only when WSL does not use mirrored networking.
2. Run the command in Windows PowerShell. The command changes `%UserProfile%\.wslconfig` and keeps
   your other settings.
3. Run `wsl --shutdown` in PowerShell. This command closes all WSL windows.
4. Open WSL again.

## Podman as Docker

Some tools use Docker, for example Testcontainers and the container tools of IDEs. The script sets up
Podman for them:

- The `docker` command runs Podman. The `podman-docker` package adds this command.
- The Podman socket gives the Docker API. systemd starts Podman when a tool connects to the socket.
- The shell settings set `DOCKER_HOST` to the socket, when the socket exists.

The socket needs systemd. On WSL, the `wsl-settings` step turns on systemd. If systemd is not
running, the `podman` step shows a note and does not turn on the socket.

## Python

The script uses uv to install the newest stable Python, for example 3.15. When you run `python` or
`python3` in a terminal, you get this Python. uv puts these commands in `~/.local/bin`, which comes
before `/usr/bin` in your `PATH`.

The script does not change the Python of Ubuntu, `/usr/bin/python3`. `apt`, `sudo` and the tools of
Ubuntu continue to use it. Packages that you install with `apt install python3-<name>` are for the
Python of Ubuntu only.

## Starship prompt

The `starship` step installs [Starship](https://starship.rs/) in `~/.local/bin`. The shell settings
load it, so a new terminal shows the Starship prompt.

If `~/.config/starship.toml` does not exist, the step makes it with the `no-nerd-font` preset:

```bash
starship preset no-nerd-font -o ~/.config/starship.toml
```

With this preset, the prompt uses plain symbols, so it works in every terminal font. You do not need
a [Nerd Font](https://www.nerdfonts.com/).

To change the prompt, edit `~/.config/starship.toml`. See the
[Starship configuration](https://starship.rs/config/). The script makes this file only when it does
not exist. It never changes the file after that. To get the preset again, delete the file and run
the script.

## Update the tools

```bash
bash ~/projects/setup-linux/install.sh --update
```

The `--update` option installs the tools that are missing. It also updates the tools that are
installed: the `apt` packages, fnm, Node, bun, uv, Python, Rust, SDKMAN, Java, Claude Code, the
Claude Code plugins and Starship.

The update keeps only the default Node version and removes the other Node versions. If a project
needs an older Node version, run `fnm use` in that project. fnm installs the version again.

The update installs the newest patch of each Python version. If there is a newer Python version, for
example 3.16, the update installs it and makes it the default. The older Python version stays
installed.

To use the updated Claude Code plugins, restart Claude Code.

## Change the shell settings

The script does not add its settings to `~/.bashrc` one by one. It adds one line to `~/.bashrc`:

```bash
[ -f ~/.config/setup-linux/bashrc ] && . ~/.config/setup-linux/bashrc
```

`~/.config/setup-linux/bashrc` is a copy of `shell/bashrc` in the repository. It has the settings of
the script: `PATH`, `JAVA_HOME`, fzf, zoxide, Starship, `DOCKER_HOST`, the WSL settings and the tokens.

To change the shell settings:

1. Edit `shell/bashrc`. Do not edit the copy in `~/.config/setup-linux`. The next run replaces it.
2. Run `bash install.sh --install`.
3. Open a new terminal.

If the copy is different from `shell/bashrc`, the script saves the old copy as `bashrc.bak` before it
copies the new file.

Some settings depend on the machine. The script writes them again on each run, to files in
`~/.config/setup-linux/env.d/`. The shell settings load these files:

| File | Contents |
| --- | --- |
| `env.d/java.sh` | `JAVA_HOME_<version>` for each JDK |
| `env.d/wsl.sh` | The Windows folders in `PATH` (WSL only) |

Older versions of the script added their settings to `~/.bashrc` directly. The script removes these
lines from `~/.bashrc`, because `shell/bashrc` has them now. Lines that tools add to `~/.bashrc`
themselves, for example SDKMAN, fnm and Rust, stay in `~/.bashrc`.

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
   If the step needs a shell setting, for example a variable or a `PATH` folder, add it to
   `shell/bashrc`. Do not add it to `~/.bashrc`.
4. Run `bash install.sh` to make sure that the new step is in the list.
5. In `tests/verify-install.sh`, add the checks for what the step installs.
6. Test the script in a container. See [Test the script in a container](#test-the-script-in-a-container).

To install other Java versions, change `JAVA_VERSIONS` in the settings at the top of `install.sh`.
The first version becomes the default.
`JAVA_HOME` points to the default version, and `JAVA_HOME_<version>` (for example `JAVA_HOME_27`)
points to each version.

## Test the script in a container

The `Containerfile` makes a clean Ubuntu 26.04 machine with a user that has `sudo` access. When you
build the image, the build runs `bash install.sh --install` on that machine. Then it runs
`tests/verify-install.sh`. The checks make sure that each tool is installed, and that a new terminal
has the environment variables and the `PATH` from `~/.bashrc`. If a step or a check fails, the build
fails.

You need Podman. The script installs it.

The `Containerfile` has a stage for each test. The `--target <stage>` option of `podman build`
selects the test. Without `--target`, Podman builds the last stage, `test`.

### Choose WSL or native Linux

The script finds WSL by the word `microsoft` in `/proc/version`. A container uses the kernel of its
host, so on WSL the script also finds WSL in the container. To test native Linux on WSL, use the
`test-linux` target. It replaces `/proc/version` with `tests/proc-version-linux` during the build.

| Test | Command | What the script does |
| --- | --- | --- |
| As WSL | `podman build -t setup-linux-test .` | Skips VS Code, runs the `wsl-settings` and `wsl-networking` steps |
| As native Linux | `podman build --target test-linux -t setup-linux-test-linux .` | Installs VS Code, skips the WSL steps |

The "As WSL" test finds WSL only when you run it on WSL. On native Linux, it tests native Linux.

### Test the update

The `test-update` target tests `bash install.sh --update` on the installed machine:

```bash
podman build --target test-update -t setup-linux-test-update .
```

The build does these steps after the install:

1. It runs `install.sh --update`. All tools are already new, so the update must not change
   `~/.bashrc`.
2. It runs `tests/make-outdated.sh`. This script installs older versions and removes the newest
   versions: Java 26, Node, Python, uv and bun. It also changes `~/.bashrc` back to how an older
   version of the script left it, with the settings in `~/.bashrc` and without `shell/bashrc`.
3. It runs `install.sh --update` again. The update must install the newest versions again, and move
   the settings from `~/.bashrc` to `shell/bashrc`.

After each update, the build runs `tests/verify-install.sh --update`. With `--update`, the checks also
make sure that uv and bun are the newest releases, and that only the newest Node LTS version is
installed.

### Run a test

1. Go to the repository:

   ```bash
   cd ~/projects/setup-linux
   ```

2. Build the image for the test. For example, for all tests on WSL:

   ```bash
   podman build -t setup-linux-test .
   podman build --target test-linux -t setup-linux-test-linux .
   podman build --target test-update -t setup-linux-test-update .
   ```

   Each build installs all tools from the internet. This takes some minutes. The `test-update` build
   uses the install of the `setup-linux-test` build again, if you build that image first.

3. Read the end of the output. If all checks pass, the output shows `all checks passed`. If a check
   fails, the output shows `FAIL` and the check, and the build stops. Above the checks, the output
   shows the summary of `install.sh`.

The image contains a copy of the repository. After you change a file, build the image again. The
build runs the install again.

### Look at the installed machine

To open a shell in the machine after a successful build, run one of these commands:

```bash
podman run --rm -it setup-linux-test
podman run --rm -it setup-linux-test-linux
podman run --rm -it setup-linux-test-update
```

In this shell, `/proc/version` is not replaced. The script and the checks find WSL again on WSL.

The container has no systemd and no Windows. The checks skip the Podman socket and the Windows
folders in `PATH` there. To check them, run `bash tests/verify-install.sh` on your own machine.

### Run the script yourself

To get only the clean machine, build the `clean` target. Then run the script in it:

```bash
podman build --target clean -t setup-linux-clean .
podman run --rm -it setup-linux-clean                # runs bash install.sh --install
podman run --rm -it setup-linux-clean bash           # opens a shell
```

To run the checks on your own machine, run `bash tests/verify-install.sh`. After an update, run
`bash tests/verify-install.sh --update`. Do not run `tests/make-outdated.sh` on your own machine. It
removes the newest versions of the tools.
