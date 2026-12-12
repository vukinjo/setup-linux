# setup-linux

Set up an Ubuntu development machine on WSL 2 with one script.
It installs the development tools, and it copies a global Claude Code configuration to `~/.claude`.

To see each item and the tools that it installs, run the script without an option:

```bash
bash setup.sh
```

## Before you start

- Use Ubuntu on WSL 2. The script was written for Ubuntu 26.04. On Ubuntu that is not WSL (native Linux or
  a container), the script leaves out the "WSL integration" items, and `shell/bashrc` does not set the
  `code` alias and `BROWSER`. It adds the "Desktop apps" items: VS Code Insiders (`code-insiders`)
  and its extensions, the ClickUp and Slack desktop apps, the Bruno API client, JetBrains Toolbox (only
  extracted: start it once for its menu entry), and the Ghostty terminal (a community AppImage, for the
  newest version). On WSL, use the Windows apps.
  The script finds WSL from `/run/WSL` or `WSL_DISTRO_NAME`. To act as on WSL, set `SETUP_WSL=1`.
- Use your normal user account. The account must have `sudo` access.
- Do not run the script with `sudo`. The script asks for your password one time, for the items that need `sudo`.

## Set up a new machine

1. Clone the repository:

   ```bash
   git clone https://github.com/vukinjo/setup-linux.git ~/projects/setup-linux
   ```

2. Run the script:

   ```bash
   bash ~/projects/setup-linux/setup.sh --install
   ```

3. In the menu, select what to install, then press Enter. See
   [Choose what to install](#choose-what-to-install).
4. Read the summary at the end of the output. The summary shows the result of each item: `ok`,
   `FAILED`, or `skipped`. If an item fails, the script continues with the other items. It skips only
   the items that need the failed item.

5. Restart WSL to use the new WSL settings. See [WSL settings](#wsl-settings).
6. Open a new terminal, or run `source ~/.bashrc`.

The script writes all output to a log file, `/tmp/setup-linux-<user>/install-<date>-<time>.log`. The
summary shows the path. The log files stay until WSL restarts. If an item fails, look for
the cause in the log file. Then run the script again. The script skips the tools that are installed.

## Choose what to install

The script shows a menu with the items in groups, for example "Languages and runtimes":

```text
Select what to install (21 of 23 selected)
↑↓ move   space select   a all   n none   enter start   q quit   [#] needed
Languages and runtimes
  [ ] php             sudo PHP of Ubuntu (php-cli) and common extensions
  [x] node                 fnm and the newest Node LTS
  [#] sdkman               SDKMAN, the Java version manager (needed by: java)
> [x] java                 Temurin JDK 26 27 (the first is the default) (needs: sdkman)
```

| Key | Effect |
| --- | --- |
| `↑` `↓` (or `k` `j`) | Go to the previous or next item |
| Space | Select or unselect the item |
| `a` | Select all items |
| `n` | Unselect all items, except the items that are always installed |
| Enter | Install the selected items |
| `q` | Quit. The script changes nothing. |

Some items need other items. When you select an item, the menu also selects the items that it needs.
For example, `java` needs `sdkman`. The menu shows what it changed at the bottom of the screen.

While a selected item needs an item, you cannot unselect that item. The menu shows it dim, with `[#]`
and the items that need it, for example `(needed by: java)`. To unselect `sdkman`, unselect `java`
first.

You cannot unselect `apt` and `shell-config`. The other items need them.

The items that need `sudo` show `sudo` before their description. The script runs them first and asks for your password one
time. Then it drops `sudo`: the other items run as you.

The script saves your choice in `~/.config/setup-linux/selection`. The next time, the menu starts with
this choice. Items that are new in the script are selected.

Some items are not selected by default, for example `php`. Select them in the menu if you want them.
`bash setup.sh` marks them with `[off by default]`. After you select one, the saved choice keeps it
selected.

To install without the menu, use one of these options:

| Command | What it installs |
| --- | --- |
| `bash setup.sh --install --all` | All items. The script saves this choice. |
| `bash setup.sh --install --only node,java` | Only these items, and the items that they need. The script does not save this choice. |
| `bash setup.sh --install-missing --all` | Only the items that are not installed completely. See [Install only what is missing](#install-only-what-is-missing). |

The options also work with `--update`. To see the names of the items, run `bash setup.sh`.

If the script does not run in a terminal, for example in a container build, it does not show the menu.
It installs the saved choice. When there is no saved choice, it installs all items, except the items
that are not selected by default.

## Check what is installed

To see which items are installed and which parts are missing, run:

```bash
bash ~/projects/setup-linux/setup.sh --check
```

The check changes nothing. It does not show the menu, does not ask for your password, and writes no
log file. It shows each item by group:

```text
Languages and runtimes
  php              missing: php-cli, php-curl, ... (not selected)
  node             ok
  uv               missing: uv's Python in ~/.local/bin
```

- `ok`: everything that the item installs is there.
- `missing: ...`: the parts of the item that are not there.
- `(not selected)`: the item is not in your saved choice.
- A yellow note in parentheses: something that the check did not check or that you must do yourself,
  for example a token that is not set.

At the end, the check shows the versions of the installed tools. The exit code is `1` if an item in
your saved choice is not installed completely. Otherwise it is `0`.

The check does not go online, so it does not find tools that have a newer version. To get the newer
versions, run `--update`. See [Update the tools](#update-the-tools).

`--check` also works with `--all` (check all items, as if all were selected) and with `--only node,java`
(check only these items and the items that they need).

## Install only what is missing

To install only the items that `--check` shows as missing, run:

```bash
bash ~/projects/setup-linux/setup.sh --install-missing
```

The script checks the items of your saved choice. Then it shows the menu with only the items that are
not installed completely selected. It also selects the items that they need, if those are not installed
completely. An item that they need and that is installed completely is not selected: the items that
need it run without it. You can change the selection in the menu. When you select an item there, the
menu also selects only the items that it needs that are not installed completely. If nothing is
missing, the script installs nothing.

`--install-missing` does not change your saved choice. It works with `--all` (the missing items of all
items) and with `--only node,java` (the missing items of these items). With these options, it does not
show the menu. It does not work with `--update`.

## Add the tokens for the Claude Code agents

The `github`, `gitlab` and `clickup` agents read data from these services. Each agent needs a token.

1. Open `~/.config/secrets.env`. The script makes this file. Only your user can read it.
2. For each service that you use, remove `# ` at the start of the line, and set the token:

   | Variable | Value |
   | --- | --- |
   | `GITHUB_TOKEN` | A fine-grained GitHub token with read-only access |
   | `GITHUB_API_URL` | The GitHub REST API address. The default is `https://api.github.com`, the public GitHub. Only the public GitHub is supported. |
   | `GITLAB_TOKEN` | A GitLab token with the `read_api` scope only |
   | `GITLAB_URL` | The address of your GitLab instance. Set it only if it is not `https://gitlab.com`. |
   | `CLICKUP_TOKEN` | Your ClickUp API token |
   | `CLICKUP_API_URL` | The ClickUp API address. Set it only if it is not `https://api.clickup.com/api/v2`. |

3. Open a new terminal.

The script never changes `~/.config/secrets.env` after it makes the file. To use a new variable in a file that exists, add its line yourself.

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

## Voice dictation in Claude Code

To talk to Claude Code, run `/voice` in Claude Code, then hold `Space` while you talk. On WSL, the
`claude-voice` item installs `sox` and `libsox-fmt-pulse`: Claude Code records with them through the
audio of WSLg. On native Linux, Claude Code records without them, so the item does not exist there. Voice dictation needs a claude.ai login and a
microphone. See [Voice dictation](https://code.claude.com/docs/en/voice-dictation).

## Turn on mirrored networking

With mirrored networking, ports work on `localhost` in both directions. For example, Windows can open
`localhost:5432` for a container that you start with `podman run -p 5432:5432`.

1. Find the PowerShell command in the `wsl-networking` step of the script output. The step shows
   the command only when WSL does not use mirrored networking.
2. Run the command in Windows PowerShell. The command changes `%UserProfile%\.wslconfig` and keeps
   your other settings.
3. Run `wsl --shutdown` in PowerShell. This command closes all WSL windows.
4. Open WSL again.

## Copy the SSH keys of Windows

The `ssh-keys` item copies your SSH keys from Windows (`%UserProfile%\.ssh`) to `~/.ssh`, so `git`
and `ssh` in WSL use the same keys as Windows. The item is not selected by default. Select it in the
menu, or run `bash setup.sh --install --only ssh-keys`.

- It copies each private key (a file that starts with `-----BEGIN ... PRIVATE KEY-----`, with any
  name) and its `.pub` file, and `known_hosts`.
- It does not copy `config`, because it often has Windows paths.
- It never replaces a file in `~/.ssh`. When `~/.ssh` has a different file with the same name, the step
  keeps it and shows a note.
- It sets the permissions that `ssh` needs: `700` for `~/.ssh`, `600` for the private keys and `644`
  for the other files.

To copy a key that you add in Windows later, run the item again.

## Podman as Docker

Some tools use Docker, for example Testcontainers and the container tools of IDEs. The script sets up
Podman for them:

- The `docker` command runs Podman. The `podman-docker` package adds this command.
- The Podman socket gives the Docker API. systemd starts Podman when a tool connects to the socket.
- The shell settings set `DOCKER_HOST` to the socket, when the socket exists.

The socket needs systemd. The `wsl-settings` step turns on systemd. If systemd is not
running, the `podman` step shows a note and does not turn on the socket.

## Python

The script uses uv to install the newest stable Python, for example 3.15. When you run `python` or
`python3` in a terminal, you get this Python. uv puts these commands in `~/.local/bin`, which comes
before `/usr/bin` in your `PATH`.

The script does not change the Python of Ubuntu, `/usr/bin/python3`. `apt`, `sudo` and the tools of
Ubuntu continue to use it. Packages that you install with `apt install python3-<name>` are for the
Python of Ubuntu only.

## PHP

The `php` item is not selected by default. Select it in the menu, or use `--only php`.

The `php` item installs PHP from the Ubuntu repository, not from a PPA. You get the PHP version of
your Ubuntu release, for example PHP 8.5 on Ubuntu 26.04. This can be older than the newest PHP
release.

The item installs `php-cli` and these extensions: curl, mbstring, xml, zip, intl and sqlite3. It does
not install the `php` package, because that package also installs the Apache web server.

To add an extension, install its package, for example `sudo apt install php-pgsql`. `--update` installs
the patch releases of PHP with the other `apt` packages.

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
bash ~/projects/setup-linux/setup.sh --update
```

The `--update` option shows the menu with all the installed items selected. It updates the selected
items: fnm, Node, bun, uv, Python, Rust, SDKMAN, Java, Claude Code, the Claude Code plugins, Starship and the AWS CLI.
It always updates the `apt` packages.

An item that is not installed completely (as `--check` shows) is disabled: the menu shows it dim, with
`[-]` and `(not installed)`, and you cannot select it. To install it, use `--install-missing`. The
items that are always installed (`apt`, `shell-config`) always run. `--update --all` updates all
the installed items. `--update --only a,b` stops when one of the items is not installed completely.
`--update` does not change the saved choice of the menu.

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
2. Run `bash setup.sh --install`.
3. Open a new terminal.

If the copy is different from `shell/bashrc`, the script saves the old copy as `bashrc.bak` before it
copies the new file.

Some settings depend on the machine. The script writes them again on each run, to files in
`~/.config/setup-linux/env.d/`. The shell settings load these files:

| File | Contents |
| --- | --- |
| `env.d/java.sh` | `JAVA_HOME_<version>` for each JDK |
| `env.d/wsl.sh` | The Windows folders in `PATH` |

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
2. Run `bash setup.sh --install`.

If a file in `~/.claude` is different from the file in `claude/`, the script saves the old file as
`<file>.bak` before it copies the new file.

### Test the API clients

The tests in `tests/agent-api/` run the scripts in `claude/bin/` with saved API answers. They do
not connect to GitHub, GitLab or ClickUp and do not need tokens.

To run the tests, run this command in the root of the repository:

```bash
bun test tests/agent-api
```

If you change the output of a script on purpose, update the snapshots:

```bash
bun test tests/agent-api --update-snapshots
```

Before you commit, examine the changes in `tests/agent-api/__snapshots__/`.

## Ticket flow

The `ticket-flow` item installs the ticket flow: slash commands that take a ClickUp ticket to the merged MR
on GitHub or GitLab, in two loops. Loop 1 settles the requirements with questions in ClickUp; loop 2
implements and acts on the review comments, and starts only when the requirements are complete. It is not
selected by default. Its loops, steps and files are in [ticket-flow/README.md](ticket-flow/README.md).

The item copies `ticket-flow/commands/` to `~/.claude/commands/`, and the other files of `ticket-flow/` to
`~/.claude/ticket-flow/`. To change the flow, edit the files in `ticket-flow/` and run
`bash setup.sh --install`, as for the Claude Code configuration.

## The files of the script

`setup.sh` has the settings and the main part. It loads the other files from `lib/` and `steps/`, so
run it from a clone of the repository. The first lines of each file describe what it does and what it
installs.

| File | Contents |
| --- | --- |
| `setup.sh` | The settings, for example `JAVA_VERSIONS`, and the options. It loads the other files and runs the selected items. |
| `lib/common.sh` | The helpers, `run_step`, which runs one item, and `run_check`, which checks one item for `--check` |
| `lib/items.sh` | `ITEM_TABLE`: the items, their groups and the items that they need. The selection and the saved choice. |
| `lib/menu.sh` | The menu |
| `lib/output.sh` | The help, the summary and the report of `--check` |
| `steps/<group>.sh` | The `step_<name>` and `check_<name>` functions of each item in the group, for example `steps/langs.sh` for "Languages and runtimes" |

## Add an item to the script

1. In `steps/<group>.sh`, add a function with the name `step_<name>`. If the name has a `-`, use `_`
   in the function name. The function stops at the first command that fails. Add the item to the
   list at the top of the file.

   In the same file, add a function with the name `check_<name>` for `--check`. It must change nothing.
   For each part that is not there, it calls `miss "<part>"`. The helpers `need_cmd`, `need_pkg` and
   `need_file` call `miss` for a command, an `apt` package or a file that is not there. To show a note,
   for example for a part that it cannot check, set `NOTE`.
2. In `ITEM_TABLE` in `lib/items.sh`, add a line for the item:

   ```text
   <name> | <group> | <flags> | <items that it needs> | <description>
   ```

   - The lines are in the order that the items run. Put the items that need `sudo` before the
     other items, and give them the `sudo` flag. Put the item after the items that it needs.
   - `<group>` is one of the groups in `GROUP_ORDER`. The menu and the help show the items by group.
     To add a group, add it to `GROUP_ORDER` and `GROUP_TITLE`, and make a `steps/<group>.sh` file.
   - `always` in `<flags>` makes an item that you cannot unselect.
   - `off` in `<flags>` makes an item that the menu does not select by default. `--all` selects it.
   - `native` in `<flags>` makes an item that the script leaves out on WSL. The items of the `wsl` group are
     left out when it is not WSL.
   - Separate the items that it needs with spaces, for example `claude-config bun`.

   If the item needs a shell setting, for example a variable or a `PATH` folder, add it to
   `shell/bashrc`. Do not add it to `~/.bashrc`.
3. Run `bash setup.sh` to make sure that the new item is in the list.
4. In `tests/verify-install.sh`, add the checks for what the item installs, in an
   `if item <name>; then ... fi` block. The checks of an item run only when the item is selected.
5. Test the script in a container. See [Test the script in a container](#test-the-script-in-a-container).

To install other VS Code extensions (not on WSL), change `VSCODE_EXTENSIONS` in the settings at the top of
`setup.sh`. The `vscode-plugins` item installs the missing ones, and `--update` updates all the
installed extensions. It does not remove an extension that you take out of the list.

To install other Java versions, change `JAVA_VERSIONS` in the settings at the top of `setup.sh`.
The first version becomes the default.
`JAVA_HOME` points to the default version, and `JAVA_HOME_<version>` (for example `JAVA_HOME_27`)
points to each version.

## Test the script in a container

The `Containerfile` makes a clean Ubuntu 26.04 machine with a user that has `sudo` access. When you
build the image, the build runs `bash setup.sh --install --all` on that machine. Then it runs
`tests/verify-install.sh` and `bash setup.sh --check --all`. Before the install, it also runs
`bash setup.sh --check --all`, which must find missing items. Then it removes `jq` and
`~/.config/starship.toml`, and runs `bash setup.sh --install-missing`, which must install only
`jq` and `starship`. It must not select `apt`: `starship` needs it, but it is installed. The checks make sure that each tool is installed, and that a new terminal
has the environment variables and the `PATH` from `~/.bashrc`. If an item or a check fails, the build
fails.

You need Podman. The script installs it.

The `Containerfile` has a stage for each test. The `--target <stage>` option of `podman build`
selects the test. Without `--target`, Podman builds the last stage, `test`.

### Test the update

The `test-update` target tests `bash setup.sh --update` on the installed machine:

```bash
podman build --target test-update -t setup-linux-test-update .
```

The build does these steps after the install:

1. It runs `setup.sh --update`. All tools are already new, so the update must not change
   `~/.bashrc`.
2. It runs `tests/make-outdated.sh`. This script installs older versions and removes the newest
   versions: Java 26, Node, Python, uv and bun. It also changes `~/.bashrc` back to how an older
   version of the script left it, with the settings in `~/.bashrc` and without `shell/bashrc`.
3. It runs `setup.sh --update` again. The update must install the newest versions again, and move
   the settings from `~/.bashrc` to `shell/bashrc`.

After each update, the build runs `tests/verify-install.sh --update`. With `--update`, the checks also
make sure that uv and bun are the newest releases, and that only the newest Node LTS version is
installed.

### Run a test

1. Go to the repository:

   ```bash
   cd ~/projects/setup-linux
   ```

2. Build the image for the test. For example, for all tests:

   ```bash
   podman build -t setup-linux-test .
   podman build --target test-update -t setup-linux-test-update .
   ```

   Each build installs all tools from the internet. This takes some minutes. The `test-update` build
   uses the install of the `setup-linux-test` build again, if you build that image first.

3. Read the end of the output. If all checks pass, the output shows `all checks passed`. If a check
   fails, the output shows `FAIL` and the check, and the build stops. Above the checks, the output
   shows the summary of `setup.sh`.

The image contains a copy of the repository. After you change a file, build the image again. The
build runs the install again.

### Look at the installed machine

To open a shell in the machine after a successful build, run one of these commands:

```bash
podman run --rm -it setup-linux-test
podman run --rm -it setup-linux-test-update
```

The container has no systemd and no Windows. The checks skip the Podman socket and the Windows
folders in `PATH` there. To check them, run `bash tests/verify-install.sh` on your own machine.

### Run the script yourself

To get only the clean machine, build the `clean` target. Then run the script in it:

```bash
podman build --target clean -t setup-linux-clean .
podman run --rm -it setup-linux-clean                # runs bash setup.sh --install
podman run --rm -it setup-linux-clean bash           # opens a shell
```

To run the checks on your own machine, run `bash tests/verify-install.sh`. After an update, run
`bash tests/verify-install.sh --update`. The checks skip the items that you did not select. Do not run `tests/make-outdated.sh` on your own machine. It
removes the newest versions of the tools.
