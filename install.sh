#!/usr/bin/env bash
# Dev machine bootstrap for Ubuntu (WSL or native Linux). Safe to re-run: skips what is installed.
#   bash install.sh --install   install what is missing
#   bash install.sh --update    install what is missing and update what is installed
#   bash install.sh [--help]    print what the script does, change nothing
# Each step runs on its own: a failed step does not stop the others, but a step that needs it is
# skipped. The summary at the end lists the result of each step. The steps are listed in main().
set -uo pipefail
shopt -s inherit_errexit

# ================================================================ settings
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_DIR="${TMPDIR:-/tmp}/setup-linux-$USER"   # temp folder: cleared when the machine (or WSL) restarts
LOG_FILE="$LOG_DIR/install-$(date +%Y%m%d-%H%M%S).log"
SECRETS_FILE="$HOME/.config/secrets.env"
SETUP_DIR="$HOME/.config/setup-linux"   # the copy of shell/bashrc, and env.d/ with the files written on each run
BASHRC_LINE='[ -f ~/.config/setup-linux/bashrc ] && . ~/.config/setup-linux/bashrc'   # the one line in ~/.bashrc
# lines that older versions of this script added to ~/.bashrc; shell/bashrc has them now
OLD_BASHRC_LINES=(
  'eval "$(fzf --bash)"'
  'eval "$(zoxide init bash)"'
  'export JAVA_HOME="$HOME/.sdkman/candidates/java/current"'
  '[ -f ~/.config/secrets.env ] && . ~/.config/secrets.env'
  'export PATH="$HOME/.local/bin:$PATH"'
  "alias code='code-insiders'"
  'export BUN_INSTALL="$HOME/.bun"'
  'export PATH="$BUN_INSTALL/bin:$PATH"'
)
JAVA_VERSIONS=(26 27)               # Temurin major versions; the first one becomes the default
# where the tools install themselves, so later steps and the summary find them
export PATH="$HOME/.local/bin:$HOME/.local/share/fnm:$HOME/.bun/bin:$HOME/.cargo/bin:$HOME/.sdkman/candidates/java/current/bin:$PATH"

# ================================================================ helpers
UPDATE=0
have()     { command -v "$1" >/dev/null 2>&1; }
is_wsl()   { [ -n "${WSL_DISTRO_NAME:-}" ] || grep -qi microsoft /proc/version 2>/dev/null; }
updating() { [ "$UPDATE" = 1 ]; }
step()     { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
warn()     { printf '\033[1;33m%s\033[0m\n' "$*"; }
add_line() { grep -qxF "$1" "$HOME/.bashrc" 2>/dev/null || echo "$1" >> "$HOME/.bashrc"; }   # once
# ini_set <section> <key> <value>: prints the INI text from stdin with key=value in [section]
# (the line of the key replaced, or the key added at the end of the section, or a new section)
ini_set() {
  awk -v sec="[$1]" -v key="$2" -v val="$3" '
    function trim(t) { gsub(/^[ \t]+|[ \t\r]+$/, "", t); return t }
    function put()   { if (!done) { print key "=" val; done = 1 } }
    /^[ \t]*\[/      { if (in_sec) put(); in_sec = (trim($0) == sec); print; next }
    in_sec && index($0, "=") { k = $0; sub(/=.*/, "", k); if (trim(k) == key) { put(); next } }
                     { print }
    END              { if (in_sec) put(); if (!done) { if (NR) print ""; print sec; print key "=" val } }'
}

# ================================================================ step runner
declare -A STATUS=()
STEPS=()

# run_step <name> <function> [<step it needs>...]
# Runs the function in a subshell with "exit on error", so a failure ends only this step.
run_step() {
  local name=$1 fn=$2 dep rc
  shift 2
  STEPS+=("$name")
  for dep in "$@"; do
    if [ "${STATUS[$dep]:-}" != ok ]; then
      STATUS[$name]="skipped: needs $dep"
      step "$name: skipped, because $dep did not succeed"
      return 0
    fi
  done
  step "$name"
  ( set -e; "$fn" )
  rc=$?
  if [ "$rc" = 0 ]; then
    STATUS[$name]=ok
  else
    STATUS[$name]="FAILED (exit $rc)"
    printf '\033[1;31m!! %s failed (exit %s); continuing with the next step\033[0m\n' "$name" "$rc"
  fi
}

# ================================================================ steps that need sudo
step_apt() {
  sudo apt-get update
  sudo apt-get install -y build-essential curl git zip unzip ca-certificates ripgrep
}

# podman-compose makes "podman compose" work; podman-docker adds a "docker" command that runs podman
step_podman() {
  sudo apt-get install -y podman podman-compose podman-docker
  sudo mkdir -p /etc/containers
  sudo touch /etc/containers/nodocker                    # "docker" does not print "Emulate Docker CLI using podman"
  # short image names (postgres:16) resolve to docker.io (docker.io/library/postgres:16)
  mkdir -p "$HOME/.config/containers/registries.conf.d"
  echo 'unqualified-search-registries = ["docker.io"]' > "$HOME/.config/containers/registries.conf.d/00-shortnames.conf"
  # The Docker API for Testcontainers and IDEs: Podman's socket, started by systemd when a tool connects.
  # shell/bashrc sets DOCKER_HOST when the socket exists.
  if systemctl --user show-environment >/dev/null 2>&1; then
    systemctl --user enable --now podman.socket
  else
    warn "note: systemd is not running, so the Podman socket for Docker tools is off. On WSL, the wsl-settings step turns systemd on: restart WSL, then run this script again."
  fi
}

# fzf: Ctrl+R history search, Ctrl+T file picker. zoxide: "z <dir>" jumps to a visited folder. jq: JSON.
# shell/bashrc loads fzf and zoxide.
step_terminal_tools() {
  sudo apt-get install -y fzf zoxide jq
}

# VS Code stable, native Linux only. On WSL, the Windows install is used (alias code=code-insiders).
step_vscode() {
  if is_wsl; then echo "WSL: not needed, the Windows install is used"; return 0; fi
  if have code; then echo "already installed"; return 0; fi
  local arch dir
  case "$(dpkg --print-architecture)" in
    amd64) arch=x64 ;;
    arm64) arch=arm64 ;;
    *) echo "unsupported architecture $(dpkg --print-architecture): not installed"; return 0 ;;
  esac
  dir="$(mktemp -d)"
  curl -fsSL -o "$dir/code.deb" "https://code.visualstudio.com/sha/download?build=stable&os=linux-deb-$arch"
  # let the package add Microsoft's apt repo, so "apt upgrade" keeps VS Code updated
  echo "code code/add-microsoft-repo boolean true" | sudo debconf-set-selections
  sudo apt-get install -y "$dir/code.deb"
  rm -rf "$dir"
}

# WSL only. /etc/wsl.conf: systemd on (for the Podman socket), and no Windows PATH in Linux: WSL adds
# all Windows PATH folders, which makes command lookup and tab completion slow. env.d/wsl.sh adds back
# the Windows folders that you use: System32, Windows, PowerShell and VS Code Insiders. wsl-open
# opens links in the browser of Windows. /etc/wsl.conf takes effect after a restart of WSL.
step_wsl_settings() {
  local conf=/etc/wsl.conf current new windows profile="" d dirs=()
  current="$(if [ -f "$conf" ]; then cat "$conf"; fi)"
  new="$(printf '%s' "$current" | ini_set boot systemd true | ini_set interop appendWindowsPath false)"
  if [ "$new" != "$current" ]; then
    printf '%s\n' "$new" | sudo tee "$conf" >/dev/null
    warn "note: /etc/wsl.conf changed. To use it, run \"wsl --shutdown\" in PowerShell (it closes all WSL windows) and open WSL again."
  else
    echo "/etc/wsl.conf: already set"
  fi
  if have wslpath; then
    windows="$(wslpath -u 'C:\Windows')"
    profile="$(cd "$windows" && ./System32/cmd.exe /c 'echo %USERPROFILE%' 2>/dev/null | tr -d '\r')" || profile=""
    if [ -n "$profile" ]; then profile="$(wslpath -u "$profile")"; fi
    for d in "$windows/System32" "$windows" "$windows/System32/WindowsPowerShell/v1.0" \
             "$profile/AppData/Local/Programs/Microsoft VS Code Insiders/bin" \
             "$(wslpath -u 'C:\Program Files')/Microsoft VS Code Insiders/bin"; do
      if [ -d "$d" ]; then dirs+=("$d"); fi
    done
  else
    echo "no wslpath (not a real WSL machine?): no Windows folders on PATH"
  fi
  mkdir -p "$SETUP_DIR/env.d" "$HOME/.local/bin"
  {
    echo "# written by install.sh (wsl-settings step) on each run: the Windows folders on PATH"
    for d in "${dirs[@]}"; do printf 'export PATH="$PATH:%s"\n' "$d"; done
  } > "$SETUP_DIR/env.d/wsl.sh"
  if [ "${#dirs[@]}" -gt 0 ]; then printf '  Windows folder on PATH: %s\n' "${dirs[@]}"; fi
  install -m 755 "$SCRIPT_DIR/shell/wsl-open" "$HOME/.local/bin/wsl-open"
}

step_apt_upgrade() {
  sudo apt-get upgrade -y                                # also podman, the terminal tools and VS Code (Linux)
}

# ================================================================ steps that run as you
git_default() { git config --global --get "$1" >/dev/null || git config --global "$1" "$2"; }   # keeps your values

step_git_defaults() {
  git_default init.defaultBranch main
  git_default push.autoSetupRemote true
  git_default pull.rebase false
  git_default core.autocrlf input                        # no Windows line endings in commits
}

step_node() {
  if ! have fnm; then
    curl -fsSL https://fnm.vercel.app/install | bash                      # also adds itself to ~/.bashrc
  elif updating; then
    curl -fsSL https://fnm.vercel.app/install | bash -s -- --skip-shell   # replaces fnm, leaves ~/.bashrc
  fi
  eval "$(fnm env --shell bash)"
  fnm install --lts
  fnm default lts-latest
  if updating; then remove_old_node; fi
}

remove_old_node() {                                      # keep only the default Node version
  local default v
  default="$(fnm list | awk '/default/ {print $2; exit}')"
  [ -n "$default" ] || return 0                          # no default found: remove nothing
  for v in $(fnm list | grep -oE 'v[0-9]+\.[0-9]+\.[0-9]+' | sort -u); do
    [ "$v" = "$default" ] || fnm uninstall "$v"
  done
}

step_bun() {
  if ! have bun; then
    curl -fsSL https://bun.sh/install | bash
  elif updating; then
    bun upgrade
  fi
  # BUN_INSTALL and PATH: shell/bashrc. The installer leaves ~/.bashrc alone here: bun is on our PATH.
}

# newest stable CPython minor version, for example 3.15 (no pre-releases, no free-threaded builds)
latest_python() { { uv python list --only-downloads --all-versions | grep -oE '^cpython-[0-9]+\.[0-9]+\.[0-9]+-linux' | sed -n 1p | grep -oE '[0-9]+\.[0-9]+'; } || true; }

step_uv() {
  local v
  if ! have uv; then
    curl -LsSf https://astral.sh/uv/install.sh | sh
  elif updating; then
    uv self update
    uv python upgrade                                    # the newest patch of each installed Python
  fi
  # The newest Python as python and python3 in ~/.local/bin, which is before /usr/bin on PATH.
  # Ubuntu's /usr/bin/python3 stays as it is: apt, sudo and Ubuntu's tools keep using it.
  # The version is explicit: without one, uv keeps any Python it has and follows a .python-version.
  v="$(latest_python)"
  [ -n "$v" ] || { echo "uv found no stable Python to install" >&2; return 1; }
  uv python install --default --preview-features python-install-default "$v"
}

step_rust() {
  if ! have rustup; then
    curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
  elif updating; then
    rustup update                                        # rustup itself and the installed toolchains
  fi
  rustup toolchain install stable
  rustup default stable
  rustup component add rust-analyzer                     # used by the rust-analyzer-lsp Claude plugin
}

load_sdkman() {                                          # sdkman's scripts use unset variables: no set -u
  set +u
  export sdkman_auto_answer=true
  . "$HOME/.sdkman/bin/sdkman-init.sh"
}

# sdk without "exit on error" and pipefail: sdkman's bash code expects some of its commands to fail
# (sdk install reads the "current" link, which a first install does not have). Returns its exit code.
run_sdk() { ( set +e +o pipefail; sdk "$@" ); }

# SDKMAN with its native commands (in ~/.sdkman/libexec): sdk home, default, current, uninstall, ...
step_sdkman() {
  local config="$HOME/.sdkman/etc/config" native="$HOME/.sdkman/libexec/home"
  if [ ! -d "$HOME/.sdkman" ]; then
    curl -fsSL "https://get.sdkman.io" | bash            # adds its init lines to ~/.bashrc
  fi
  # turn the native commands on; sdk reads this file on every call, selfupdate keeps a "false"
  if grep -q '^sdkman_native_enable=' "$config"; then
    sed -i 's/^sdkman_native_enable=.*/sdkman_native_enable=true/' "$config"
  else
    echo 'sdkman_native_enable=true' >> "$config"
  fi
  load_sdkman
  if [ ! -x "$native" ]; then
    run_sdk selfupdate force                             # an older install: adds the native commands
  elif updating; then
    run_sdk selfupdate                                   # sdkman itself, the script and the native commands
  fi
  if updating; then run_sdk update; fi                   # its list of versions
  [ -x "$native" ] || { echo "the SDKMAN native commands are not installed: no build for this platform?" >&2; return 1; }
}

latest_temurin() { { run_sdk list java | grep -oE "[[:space:]]$1([.+][0-9.+]*)?-tem\b" | sed -n 1p | tr -d '[:space:]'; } || true; }

# JAVA_HOME_<version> for each JDK goes to env.d/java.sh, written again on each run; JAVA_HOME: shell/bashrc
step_java() {
  load_sdkman
  local v id home default="" lines=()
  for v in "${JAVA_VERSIONS[@]}"; do
    id="$(latest_temurin "$v")"
    [ -n "$id" ] || { echo "no Temurin build found for Java $v" >&2; return 1; }
    [ -n "$default" ] || default="$id"
    run_sdk home java "$id" >/dev/null 2>&1 || run_sdk install java "$id"   # "sdk home" fails if not installed
    home="$(run_sdk home java "$id")"
    lines+=("export JAVA_HOME_$v=\"$home\"")
  done
  run_sdk default java "$default"
  mkdir -p "$SETUP_DIR/env.d"
  printf '%s\n' "# written by install.sh (java step) on each run: the folder of each JDK" "${lines[@]}" > "$SETUP_DIR/env.d/java.sh"
}

step_secrets() {
  if [ ! -f "$SECRETS_FILE" ]; then                      # never overwrite tokens you already filled in
    mkdir -p "$(dirname "$SECRETS_FILE")"
    cat > "$SECRETS_FILE" <<'EOF'
# Tokens for the Claude Code service agents. ~/.bashrc loads this file. Keep it private (mode 600).
# To set a token, remove the leading "# " of its line and fill in the value.
# export GITHUB_TOKEN="github_pat_..."    # fine-grained, read-only
# export GITLAB_TOKEN="glpat-..."         # read_api scope only
# export GITLAB_URL="https://gitlab.com"  # only if your GitLab is not gitlab.com
# export CLICKUP_TOKEN="pk_..."
# export CLICKUP_TEAM_ID="..."            # only for custom task ids such as ABC-123
EOF
  fi
  chmod 600 "$SECRETS_FILE"                              # shell/bashrc loads it
}

step_claude() {
  if ! have claude; then
    curl -fsSL https://claude.ai/install.sh | bash
  elif updating; then
    claude update
  fi
}

# Copies everything in ./claude (next to this script) into ~/.claude. {{CLAUDE_HOME}} in a file
# becomes the absolute path of ~/.claude (the agent hooks need it). A changed file is kept as <file>.bak.
step_claude_config() {
  if [ ! -d "$SCRIPT_DIR/claude" ]; then echo "no claude/ folder next to the script: nothing to copy"; return 0; fi
  local src dst rendered
  rendered="$(mktemp)"
  while IFS= read -r -d '' src; do
    dst="$HOME/.claude/${src#"$SCRIPT_DIR/claude/"}"
    mkdir -p "$(dirname "$dst")"
    sed "s#{{CLAUDE_HOME}}#$HOME/.claude#g" "$src" > "$rendered"
    if [ -f "$dst" ] && ! cmp -s "$rendered" "$dst"; then
      cp "$dst" "$dst.bak"
      echo "backed up $dst -> $dst.bak"
    fi
    cp "$rendered" "$dst"
    chmod --reference="$src" "$dst"
  done < <(find "$SCRIPT_DIR/claude" -type f -print0)
  rm -f "$rendered"
}

step_agent_hooks() {
  local t
  for t in test-bun-script-only.sh test-read-only-bash.sh; do
    if [ -f "$HOME/.claude/hooks/$t" ]; then bash "$HOME/.claude/hooks/$t"; else echo "$t not installed"; fi
  done
  if [ -f "$SECRETS_FILE" ]; then . "$SECRETS_FILE"; fi
  [ -n "${GITHUB_TOKEN:-}" ] || warn "note: GITHUB_TOKEN is not set; add a read-only fine-grained token to $SECRETS_FILE for the github agent"
  [ -n "${GITLAB_TOKEN:-}" ] || warn "note: GITLAB_TOKEN is not set; add a read_api token to $SECRETS_FILE for the gitlab agent (and GITLAB_URL if it is not gitlab.com)"
  [ -n "${CLICKUP_TOKEN:-}" ] || warn "note: CLICKUP_TOKEN is not set; add it to $SECRETS_FILE for the clickup agent (optional: CLICKUP_TEAM_ID, only for custom task ids such as ABC-123)"
}

step_claude_plugins() {
  claude plugin install ponytail --marketplace DietrichGebert/ponytail --yes   # no-op if installed
  claude plugin install rust-analyzer-lsp@anthropic-plugin-directory --yes
  claude plugin install egm --marketplace google/elephant-goldfish-model --yes
  if updating; then
    claude plugin marketplace update                     # refresh all plugin catalogs
    local p
    for p in ponytail@ponytail rust-analyzer-lsp@anthropic-plugin-directory egm@egm; do
      claude plugin update "$p"                          # takes effect after a Claude Code restart
    done
  fi
}

# Starship prompt, in ~/.local/bin. The installer always installs the newest release, so --update runs it
# again. shell/bashrc loads it. ~/.config/starship.toml gets the no-nerd-font preset (plain symbols, no
# Nerd Font needed), only when the file does not exist: your own prompt settings stay.
step_starship() {
  local config="$HOME/.config/starship.toml"
  if ! have starship || updating; then
    mkdir -p "$HOME/.local/bin"
    curl -fsSL https://starship.rs/install.sh | sh -s -- --yes --bin-dir "$HOME/.local/bin"
  else
    echo "already installed"
  fi
  if [ ! -f "$config" ]; then
    mkdir -p "$(dirname "$config")"
    starship preset no-nerd-font -o "$config"
    echo "wrote the no-nerd-font preset to $config"
  else
    echo "$config exists: not changed"
  fi
}

step_projects_dir() {
  mkdir -p "$HOME/projects"
}

# Copies shell/bashrc to ~/.config/setup-linux/bashrc (a changed copy is kept as .bak), and adds the one
# line to ~/.bashrc that loads it. Removes the lines that older versions of this script added to ~/.bashrc.
step_shell_config() {
  local src="$SCRIPT_DIR/shell/bashrc" dst="$SETUP_DIR/bashrc" tmp
  mkdir -p "$SETUP_DIR"
  if [ -f "$dst" ] && ! cmp -s "$src" "$dst"; then
    cp "$dst" "$dst.bak"
    echo "backed up $dst -> $dst.bak"
  fi
  cp "$src" "$dst"
  touch "$HOME/.bashrc"
  tmp="$(mktemp)"
  awk 'NR == FNR { old[$0] = 1; next } !($0 in old) && !/^export JAVA_HOME_[0-9]+=".*\/\.sdkman\/candidates\/java\//' \
    <(printf '%s\n' "${OLD_BASHRC_LINES[@]}") "$HOME/.bashrc" > "$tmp"
  if ! cmp -s "$tmp" "$HOME/.bashrc"; then
    cat "$tmp" > "$HOME/.bashrc"                         # keeps the permissions of ~/.bashrc
    echo "removed the lines of older versions of this script from ~/.bashrc"
  fi
  rm -f "$tmp"
  add_line "$BASHRC_LINE"
}

step_wsl_networking() {
  if [ "$(wslinfo --networking-mode 2>/dev/null || true)" = mirrored ]; then echo "already mirrored"; return 0; fi
  cat <<'EOF'
WSL uses NAT networking. Mirrored networking makes ports work on localhost in both directions
(for example, a container started with "podman run -p 5432:5432" is reachable as localhost:5432).
To turn it on, run this in Windows PowerShell. It sets networkingMode=mirrored in
%UserProfile%\.wslconfig and keeps your other settings:

$f = "$env:USERPROFILE\.wslconfig"; $c = if (Test-Path $f) { [IO.File]::ReadAllText($f) } else { '' }; if ($c -match '(?m)^[ \t]*networkingMode[ \t]*=') { $c = $c -replace '(?m)^[ \t]*networkingMode[ \t]*=.*?(?=\r?$)', 'networkingMode=mirrored' } elseif ($c -match '(?m)^\[wsl2\][ \t]*(?=\r?$)') { $c = $c -replace '(?m)^\[wsl2\][ \t]*(?=\r?$)', "[wsl2]`r`nnetworkingMode=mirrored" } else { $c = ($c.TrimEnd() + "`r`n`r`n[wsl2]`r`nnetworkingMode=mirrored`r`n").TrimStart() }; [IO.File]::WriteAllText($f, $c)

Then run "wsl --shutdown" in PowerShell (it closes all WSL windows) and open WSL again.
EOF
}

# ================================================================ help
usage() {
  cat <<EOF
Dev machine setup for Ubuntu (WSL or native Linux).

Usage:
  bash install.sh --install   install what is missing (safe to re-run)
  bash install.sh --update    install what is missing and update what is installed
  bash install.sh [--help]    print this text and change nothing

Steps, in order. A failed step does not stop the others. A step is skipped when a step it needs failed.
  With sudo (one password prompt):
    apt              build-essential, curl, git, zip, unzip, ca-certificates, ripgrep
    podman           podman, podman-compose, and podman-docker (a "docker" command);
                     short image names resolve to docker.io; the Podman socket
                     for Docker tools (needs systemd)
    terminal-tools   fzf, zoxide and jq
    vscode           VS Code stable, native Linux only                          needs: apt
    wsl-settings     /etc/wsl.conf: systemd on, no Windows PATH (faster commands);
                     the Windows folders you use on PATH, and wsl-open          WSL only
    apt-upgrade      apt-get upgrade                                            --update only
  As you:
    git-defaults     default branch main, push.autoSetupRemote, pull.rebase false,
                     core.autocrlf input; only the ones you have not set        needs: apt
    node             fnm and the latest Node LTS as default;
                     --update also removes the other Node versions              needs: apt
    bun              bun                                                        needs: apt
    uv               uv, and the newest Python as python and python3 in ~/.local/bin;
                     Ubuntu's /usr/bin/python3 stays as it is                   needs: apt
    rust             rustup, stable toolchain, rust-analyzer                    needs: apt
    sdkman           SDKMAN with its native commands                            needs: apt
    java             latest Temurin ${JAVA_VERSIONS[*]}, the first as default; JAVA_HOME
                     and JAVA_HOME_<version> for each one                       needs: sdkman
    secrets          ~/.config/secrets.env for the agent tokens
    claude           Claude Code                                                needs: apt
    claude-config    copies ./claude to ~/.claude (a changed file is kept as .bak)
    agent-hooks      self-checks of the agent hooks, notes for missing tokens   needs: claude-config, bun
    claude-plugins   ponytail, rust-analyzer-lsp, egm                           needs: claude
    starship         the Starship prompt, in ~/.local/bin; the no-nerd-font preset
                     in ~/.config/starship.toml, if that file does not exist    needs: apt
    projects-dir     ~/projects
    shell-config     copies shell/bashrc to ~/.config/setup-linux/bashrc and loads
                     it from ~/.bashrc; removes the lines of older versions
    wsl-networking   prints a PowerShell command for mirrored networking        WSL only

--update also runs the updater of each installed tool: fnm, bun upgrade, uv self update,
uv python upgrade and the newest Python, rustup update, sdk selfupdate and update, claude update,
the Claude plugin updates, and the Starship installer.
The output is also saved to $LOG_DIR/install-<date>-<time>.log (cleared on restart).
EOF
}

# ================================================================ summary
summary() {
  local name status failed=0
  step "summary"
  for name in "${STEPS[@]}"; do
    status="${STATUS[$name]}"
    case "$status" in
      ok)      printf '  \033[32m%-16s ok\033[0m\n' "$name" ;;
      FAILED*) printf '  \033[31m%-16s %s\033[0m\n' "$name" "$status"; failed=1 ;;
      *)       printf '  \033[33m%-16s %s\033[0m\n' "$name" "$status" ;;
    esac
  done
  echo
  if have fnm;    then echo "  node   $(fnm exec --using=default node -v 2>/dev/null)"; fi
  if have bun;    then echo "  bun    $(bun -v)"; fi
  if have uv;     then echo "  $(uv --version)"; fi
  if [ -x "$HOME/.local/bin/python3" ]; then echo "  $("$HOME/.local/bin/python3" --version) (Ubuntu: $(/usr/bin/python3 --version 2>&1))"; fi
  if have rustc;  then echo "  $(rustc --version)"; fi
  if have java;   then echo "  $(java -version 2>&1 | head -1)"; fi
  if have claude; then echo "  claude $(claude --version)"; fi
  if have starship; then echo "  $(starship --version | head -n 1)"; fi
  echo
  echo "Open a new shell (or run: source ~/.bashrc). Log: $LOG_FILE"
  return "$failed"
}

# ================================================================ main
main() {
  case "${1:-}" in
    --install) ;;
    --update) UPDATE=1 ;;
    ""|-h|--help) usage; return 0 ;;
    *) echo "unknown option: $1" >&2; echo >&2; usage >&2; return 1 ;;
  esac
  if [ "$(id -u)" -eq 0 ]; then
    echo "Run this as your normal user (bash install.sh --install), not with sudo." >&2
    return 1
  fi
  mkdir -p -m 700 "$LOG_DIR"                             # only you can read the logs
  exec > >(tee -a "$LOG_FILE") 2>&1                      # everything below also goes to the log
  echo "logging to $LOG_FILE"

  #        name            function             steps it needs
  # -- with sudo (one password prompt)
  run_step apt             step_apt
  run_step podman          step_podman
  run_step terminal-tools  step_terminal_tools
  run_step vscode          step_vscode          apt
  if is_wsl; then
  run_step wsl-settings    step_wsl_settings
  fi
  if updating; then
  run_step apt-upgrade     step_apt_upgrade
  fi
  sudo -k                                                # drop sudo; everything below runs as you
  # -- as you
  run_step git-defaults    step_git_defaults    apt
  run_step node            step_node            apt
  run_step bun             step_bun             apt
  run_step uv              step_uv              apt
  run_step rust            step_rust            apt
  run_step sdkman          step_sdkman          apt
  run_step java            step_java            sdkman
  run_step secrets         step_secrets
  run_step claude          step_claude          apt
  run_step claude-config   step_claude_config
  run_step agent-hooks     step_agent_hooks     claude-config bun
  run_step claude-plugins  step_claude_plugins  claude
  run_step starship        step_starship        apt
  run_step projects-dir    step_projects_dir
  run_step shell-config    step_shell_config
  if is_wsl; then
  run_step wsl-networking  step_wsl_networking
  fi
  summary
}

[ -n "${INSTALL_SH_NO_MAIN:-}" ] || main "$@"    # INSTALL_SH_NO_MAIN=1: load the functions only (for tests)
