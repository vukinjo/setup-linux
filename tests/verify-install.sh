#!/usr/bin/env bash
# Checks that setup.sh --install left everything in place: the tools, the files it writes, and the
# variables and PATH that a new terminal gets from ~/.bashrc. Prints one line per check. Checks only the
# items of the saved choice (~/.config/setup-linux/selection, as setup.sh reads it); skips the others.
#   bash tests/verify-install.sh            after setup.sh --install
#   bash tests/verify-install.sh --update   after setup.sh --update: also checks that uv and bun are
#                                           the newest releases and that only the newest Node LTS is left
# Exit code 0: all checks passed, 1: at least one failed.
# It runs itself as an interactive shell, because ~/.bashrc does nothing in a non-interactive one.
if [[ $- != *i* ]]; then
  exec bash -i "$0" "$@" 2> >(grep -v -e 'cannot set terminal process group' -e 'no job control' >&2)
fi
set +H                                                   # no "!" history expansion in this file
UPDATE=0
case "${1:-}" in
  "") ;;
  --update) UPDATE=1 ;;
  *) echo "unknown option: $1 (use --update or nothing)" >&2; exit 2 ;;
esac
SETUP_SH="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/setup.sh"
REPO_DIR="$(dirname "$SETUP_SH")"

# settings of setup.sh, read in a subshell so its PATH does not leak into the checks
eval "$(SETUP_SH_NO_MAIN=1 bash -c '. "$1"; declare -p JAVA_VERSIONS VSCODE_EXTENSIONS SECRETS_FILE SETUP_DIR SELECTION_FILE BASHRC_LINE OLD_BASHRC_LINES; load_selection; declare -p SEL; echo "PYTHON_LATEST=$(latest_python)"; load_sdkman >/dev/null 2>&1; for v in "${JAVA_VERSIONS[@]}"; do echo "JAVA_LATEST_$v=$(latest_temurin "$v")"; done' _ "$SETUP_SH")"

FAILED=0
pass() { printf '  \033[32mok\033[0m    %s\n' "$1"; }
skip() { printf '  \033[33mskip\033[0m  %s\n' "$1"; }
fail() { printf '  \033[31mFAIL\033[0m  %s\n' "$1"; FAILED=$((FAILED + 1)); }
section() { printf '\n\033[1m%s\033[0m\n' "$1"; }
check() { local what=$1; shift; if "$@" >/dev/null 2>&1; then pass "$what"; else fail "$what"; fi; }
cmd()       { check "command $1" command -v "$1"; }
env_dir()   { if [ -n "${!1:-}" ] && [ -d "${!1}" ]; then pass "$1=${!1}"; else fail "$1 is not set to a folder (${!1:-unset})"; fi; }
bashrc()    { check "~/.bashrc: $1" grep -qxF "$1" "$HOME/.bashrc"; }
on_path()   { case ":$PATH:" in *":$1:"*) pass "PATH has $1" ;; *) fail "PATH does not have $1" ;; esac; }
want()      { [ "${SEL[$1]:-0}" = 1 ]; }
# item <id>: prints the title; returns 1 (and prints a skip line) when the item is not selected
item()      { section "$1"; want "$1" && return 0; skip "not selected"; return 1; }
java_major() { "$1/bin/java" -version 2>&1 | sed -n '1s/.*version "\([0-9]*\).*/\1/p'; }

section "apt"
for c in gcc make curl git zip unzip; do cmd "$c"; done
for p in build-essential ca-certificates; do check "package $p" dpkg -s "$p"; done

if item podman; then
  cmd podman
  cmd podman-compose
  check "short image names resolve to docker.io" grep -q 'docker.io' "$HOME/.config/containers/registries.conf.d/00-shortnames.conf"
  check "docker is podman (podman-docker)" bash -c 'docker --version | grep -qi podman'
  check "docker does not print the emulation message" test -f /etc/containers/nodocker
  if systemctl --user show-environment >/dev/null 2>&1; then
    check "the Podman socket is on" systemctl --user is-enabled podman.socket
    sock="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/podman/podman.sock"
    if [ "${DOCKER_HOST:-}" = "unix://$sock" ]; then pass "DOCKER_HOST=$DOCKER_HOST"; else fail "DOCKER_HOST is ${DOCKER_HOST:-unset}, not unix://$sock"; fi
  else
    skip "the Podman socket and DOCKER_HOST: systemd is not running"
  fi
fi

if item fzf; then
  cmd fzf
  if declare -F __fzf_history__ >/dev/null; then pass "fzf is loaded (Ctrl+R)"; else fail "fzf is not loaded"; fi
fi

if item zoxide; then
  cmd zoxide
  if [ "$(type -t z)" = function ]; then pass "zoxide is loaded (z)"; else fail "zoxide is not loaded"; fi
fi

if item jq; then
  cmd jq
fi

if item ripgrep; then
  cmd rg
fi

if item shellcheck; then
  cmd shellcheck
fi

if item hyperfine; then
  cmd hyperfine
fi

if item wsl-settings; then
  check "/etc/wsl.conf: systemd=true" grep -qx 'systemd=true' /etc/wsl.conf
  check "/etc/wsl.conf: appendWindowsPath=false" grep -qx 'appendWindowsPath=false' /etc/wsl.conf
  check "$SETUP_DIR/env.d/wsl.sh exists" test -f "$SETUP_DIR/env.d/wsl.sh"
  if alias code 2>/dev/null | grep -q code-insiders; then pass "alias code=code-insiders"; else fail "no alias code=code-insiders"; fi
  if command -v wslpath >/dev/null; then                   # a real WSL machine, not the test container
    for c in cmd.exe explorer.exe powershell.exe code-insiders; do cmd "$c"; done
  else
    skip "the Windows folders on PATH: no wslpath (the test container)"
  fi
  if [ "$(command -v wsl-open)" = "$HOME/.local/bin/wsl-open" ]; then pass "command wsl-open"; else fail "wsl-open is not in ~/.local/bin"; fi
  if [ "${BROWSER:-}" = wsl-open ]; then pass "BROWSER=wsl-open"; else fail "BROWSER is ${BROWSER:-unset}, not wsl-open"; fi
fi

if item ssh-keys; then
  if command -v wslpath >/dev/null; then                   # a real WSL machine, not the test container
    check "~/.ssh has mode 700" bash -c '[ "$(stat -c %a "$HOME/.ssh")" = 700 ]'
    for f in "$HOME"/.ssh/*; do
      [ -f "$f" ] && head -n 1 "$f" | grep -q -- '-----BEGIN .*PRIVATE KEY-----' || continue
      check "private key ~/.ssh/${f##*/} has mode 600" bash -c '[ "$(stat -c %a "$1")" = 600 ]' _ "$f"
    done
  else
    skip "the SSH keys of Windows: no wslpath (the test container)"
  fi
fi

if item vscode-insiders; then
  cmd code-insiders
fi

if item vscode-plugins; then
  for e in "${VSCODE_EXTENSIONS[@]}"; do check "VS Code extension $e" bash -c 'code-insiders --list-extensions | grep -qixF "$1"' _ "$e"; done
fi

if item clickup; then
  check "ClickUp in ~/.local/opt/clickup" test -x "$HOME/.local/opt/clickup/desktop"
  check "the ClickUp menu entry" test -f "$HOME/.local/share/applications/clickup.desktop"
fi

if item jetbrains; then
  check "JetBrains Toolbox in ~/.local/opt/jetbrains-toolbox" test -x "$HOME/.local/opt/jetbrains-toolbox/bin/jetbrains-toolbox"
fi

if item ghostty; then
  check "Ghostty runs" "$HOME/.local/opt/ghostty/AppRun" +version
  check "the Ghostty menu entry" test -f "$HOME/.local/share/applications/com.mitchellh.ghostty.desktop"
fi

if item bruno; then
  cmd bruno
fi

if item slack; then
  check "Slack in /usr/lib/slack" test -x /usr/lib/slack/slack
  check "no slack.list of the Slack cron job" test ! -e /etc/apt/sources.list.d/slack.list
fi

if item git-defaults; then
  for k in init.defaultBranch push.autoSetupRemote pull.rebase core.autocrlf; do
    check "git config $k" git config --global --get "$k"
  done
fi

if item php; then
  cmd php
  check "php-cli is the package of Ubuntu" dpkg -s php-cli
  for e in curl mbstring xml zip intl sqlite3; do check "PHP extension $e" bash -c 'php -m | grep -qix "$1"' _ "$e"; done
fi

if item node; then
  cmd fnm
  cmd node
  check "fnm has a default Node version" bash -c 'fnm list | grep -q default'
  if [ "$UPDATE" = 1 ]; then
    newest="$(fnm list-remote --lts | grep -oE '^v[0-9.]+' | sort -V | tail -n 1)"
    if [ "$(node -v)" = "$newest" ]; then pass "node is $newest, the newest LTS"; else fail "node is $(node -v), the newest LTS is ${newest:-unknown}"; fi
    n="$(fnm list | grep -cE '^\* v[0-9]')"
    if [ "$n" = 1 ]; then pass "only one Node version is installed"; else fail "$n Node versions are installed, --update keeps only the default"; fi
  fi
fi

if item bun; then
  cmd bun
  env_dir BUN_INSTALL
  if [ "$UPDATE" = 1 ]; then
    newest="$(curl -fsS https://registry.npmjs.org/bun | jq -r '."dist-tags".latest')"
    if [ "$(bun --version)" = "$newest" ]; then pass "bun is $newest, the newest release"; else fail "bun is $(bun --version), the newest release is ${newest:-unknown}"; fi
  fi
fi

if item uv; then
  cmd uv
  if [ "$UPDATE" = 1 ]; then
    newest="$(curl -fsS https://pypi.org/pypi/uv/json | jq -r '.info.version')"
    if [ "$(uv --version | cut -d' ' -f2)" = "$newest" ]; then pass "uv is $newest, the newest release"; else fail "$(uv --version), the newest release is ${newest:-unknown}"; fi
  fi
  for c in python python3; do
    if [ "$(command -v "$c")" = "$HOME/.local/bin/$c" ]; then pass "$c is uv's Python in ~/.local/bin"; else fail "$c is $(command -v "$c" || echo missing), not uv's Python in ~/.local/bin"; fi
  done
  v="$(python3 -c 'import sys; print("%d.%d" % sys.version_info[:2])' 2>/dev/null)"
  if [ -n "$PYTHON_LATEST" ] && [ "$v" = "$PYTHON_LATEST" ]; then pass "python3 is Python $v, the newest stable"; else fail "python3 is Python ${v:-?}, the newest stable is ${PYTHON_LATEST:-unknown}"; fi
  check "Ubuntu's /usr/bin/python3 is still from an Ubuntu package" dpkg -S "$(readlink -f /usr/bin/python3)"
fi

if item rust; then
  for c in rustup rustc cargo rust-analyzer; do cmd "$c"; done
  check "rustup default is stable" bash -c 'rustup default | grep -q ^stable'
fi

if item sdkman; then
  if [ "$(type -t sdk)" = function ]; then pass "sdk is loaded"; else fail "sdk is not loaded"; fi
  env_dir SDKMAN_DIR
  check "native commands are on" grep -qx 'sdkman_native_enable=true' "$HOME/.sdkman/etc/config"
  check "native commands are installed" test -x "$HOME/.sdkman/libexec/home"
fi

if item java; then
  env_dir JAVA_HOME
  for v in "${JAVA_VERSIONS[@]}"; do
    env_dir "JAVA_HOME_$v"
    h="JAVA_HOME_$v"
    if [ "$(java_major "${!h:-/nonexistent}")" = "$v" ]; then pass "\$JAVA_HOME_$v/bin/java is Java $v"; else fail "\$JAVA_HOME_$v/bin/java is not Java $v"; fi
    l="JAVA_LATEST_$v"
    newest="$(sdk home java "${!l:-none}" 2>/dev/null)"
    if [ -n "$newest" ] && [ "${!h:-}" = "$newest" ]; then pass "\$JAVA_HOME_$v is the newest build, ${!l}"; else fail "\$JAVA_HOME_$v is not the newest build (${!l:-unknown})"; fi
  done
  default="${JAVA_VERSIONS[0]}"
  if [ "$(java_major "${JAVA_HOME:-/nonexistent}")" = "$default" ]; then pass "\$JAVA_HOME is Java $default (the default)"; else fail "\$JAVA_HOME is not Java $default"; fi
  h="JAVA_HOME_$default"
  if [ "$(readlink -f "${JAVA_HOME:-/nonexistent}")" = "$(readlink -f "${!h:-/none}")" ]; then pass "the default Java is \$JAVA_HOME_$default"; else fail "the default Java is not \$JAVA_HOME_$default"; fi
  if [ "$(command -v java)" = "$JAVA_HOME/bin/java" ]; then pass "java on PATH is \$JAVA_HOME/bin/java"; else fail "java on PATH is $(command -v java || echo missing)"; fi
fi

if item secrets; then
  check "$SECRETS_FILE exists" test -f "$SECRETS_FILE"
  check "$SECRETS_FILE has mode 600" bash -c '[ "$(stat -c %a "$1")" = 600 ]' _ "$SECRETS_FILE"
fi

if item claude; then
  cmd claude
  check "claude --version" claude --version
fi

if item claude-voice; then
  for p in sox libsox-fmt-pulse; do check "package $p" dpkg -s "$p"; done
fi

if item claude-config; then
  missing=0
  while IFS= read -r -d '' src; do
    [ -f "$HOME/.claude/${src#"$REPO_DIR/claude/"}" ] || { fail "missing ~/.claude/${src#"$REPO_DIR/claude/"}"; missing=1; }
  done < <(find "$REPO_DIR/claude" -type f -print0)
  [ "$missing" = 1 ] || pass "every file of claude/ is in ~/.claude"
  check "no {{CLAUDE_HOME}} left in ~/.claude" bash -c '! grep -rqF "{{CLAUDE_HOME}}" "$HOME/.claude/CLAUDE.md" "$HOME/.claude/settings.json" "$HOME/.claude/agents" "$HOME/.claude/bin" "$HOME/.claude/hooks" "$HOME/.claude/rules"'
fi

if item claude-plugins; then
  plugins="$(claude plugin list 2>&1)"
  for p in ponytail@ponytail rust-analyzer-lsp@anthropic-plugin-directory egm@egm; do
    if grep -qF "$p" <<< "$plugins"; then pass "plugin $p"; else fail "plugin $p is not installed"; fi
  done
fi

if item ticket-flow; then
  missing=0
  for src in "$REPO_DIR"/ticket-flow/* "$REPO_DIR"/ticket-flow/commands/tf-*.md; do
    [ -f "$src" ] || continue
    case "$src" in */commands/*) dst="$HOME/.claude/commands/${src##*/}" ;; *) dst="$HOME/.claude/ticket-flow/${src##*/}" ;; esac
    [ -f "$dst" ] || { fail "missing $dst"; missing=1; }
  done
  [ "$missing" = 1 ] || pass "every file of ticket-flow/ is installed"
  old=""
  for dst in "$HOME"/.claude/commands/tf-*.md; do
    [ -f "$dst" ] && [ ! -f "$REPO_DIR/ticket-flow/commands/${dst##*/}" ] && old+=" ${dst##*/}"
  done
  if [ -z "$old" ]; then pass "no old tf- commands in ~/.claude/commands"; else fail "old tf- commands in ~/.claude/commands:$old"; fi
  check "no {{CLAUDE_HOME}} left in the ticket flow" bash -c '! grep -rqF "{{CLAUDE_HOME}}" "$HOME/.claude/ticket-flow" "$HOME"/.claude/commands/tf-*.md'
fi

if item starship; then
  cmd starship
  if declare -F starship_precmd >/dev/null; then pass "starship is loaded (the prompt)"; else fail "starship is not loaded"; fi
  check "~/.config/starship.toml exists" test -f "$HOME/.config/starship.toml"
fi

if item awscli; then
  check "aws is in ~/.local/bin" test "$(command -v aws)" = "$HOME/.local/bin/aws"
  check "aws is AWS CLI v2" bash -c 'aws --version | grep -q "^aws-cli/2\."'
fi

if item projects-dir; then
  check "~/projects exists" test -d "$HOME/projects"
fi

section "shell-config"
check "$SETUP_DIR/bashrc is the same as shell/bashrc" cmp -s "$REPO_DIR/shell/bashrc" "$SETUP_DIR/bashrc"
bashrc "$BASHRC_LINE"
if want java; then check "$SETUP_DIR/env.d/java.sh exists" test -f "$SETUP_DIR/env.d/java.sh"; fi
old="$(grep -xF -f <(printf '%s\n' "${OLD_BASHRC_LINES[@]}") "$HOME/.bashrc"; grep -E '^export JAVA_HOME_[0-9]+=".*/\.sdkman/candidates/java/' "$HOME/.bashrc")"
if [ -z "$old" ]; then pass "no lines of older versions of setup.sh in ~/.bashrc"; else fail "lines of older versions in ~/.bashrc: $old"; fi
on_path "$HOME/.local/bin"
dups="$(grep -E '^(export|eval|alias|source|\.|\[) ' "$HOME/.bashrc" | sort | uniq -d)"
if [ -z "$dups" ]; then pass "no line is twice in ~/.bashrc"; else fail "lines that are twice in ~/.bashrc: $dups"; fi

echo
if [ "$FAILED" = 0 ]; then
  printf '\033[32mall checks passed\033[0m\n'
else
  printf '\033[31m%s check(s) failed\033[0m\n' "$FAILED"
fi
exit $((FAILED > 0))
