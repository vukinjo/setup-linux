# shellcheck shell=bash
# The list of items: ITEM_TABLE, the groups of the menu, and what each item needs. Also the selection:
# which items are selected, selecting the items they need, and the saved choice in SELECTION_FILE.
# setup.sh loads this file after its settings (ITEM_TABLE uses JAVA_VERSIONS). Installs nothing.

# ================================================================ items
# What the menu shows and main() runs, one item per line, in the order they run:
#   id | group | flags | needs | label
# flags: "sudo" for the items that need sudo (they run first, so the password is asked one time);
#        "always" for the items that you cannot unselect;
#        "off" for the items that the menu does not select by default (--all selects them);
#        "native" for the items that are left out on WSL (the items of the wsl group are left out elsewhere).
#        "noupdate" for the items that have nothing to update: --update leaves them out.
# needs: the items that it needs, separated by spaces. Selecting the item in the menu selects them, and
#        locks them while it is selected. The item is skipped when one of them fails. An item can need only an item above it.
# step_<id> runs the item (a "-" in the id becomes "_").
ITEM_TABLE="
apt            | basics     | sudo        |                   | build-essential, curl, git, zip, unzip, ca-certificates
podman         | containers | sudo        | apt               | podman, podman-compose, a 'docker' command, the Docker API socket
fzf            | terminal   | sudo        | apt               | fzf: Ctrl+R searches the history, Ctrl+T picks a file
zoxide         | terminal   | sudo        | apt               | zoxide: 'z <folder>' jumps to a folder that you visited
jq             | terminal   | sudo        | apt               | jq: JSON on the command line
ripgrep        | terminal   | sudo        | apt               | ripgrep (rg): fast search in files
shellcheck     | terminal   | sudo        | apt               | ShellCheck: finds bugs in shell scripts
hyperfine      | terminal   | sudo        | apt               | hyperfine: benchmarks commands
wsl-settings   | wsl        | sudo        |                   | /etc/wsl.conf: systemd on, no Windows PATH; wsl-open
claude-voice   | wsl        | sudo        | apt               | SoX, for /voice (voice dictation) in Claude Code
php            | langs      | sudo off    | apt               | PHP of Ubuntu (php-cli) and common extensions
vscode-insiders| apps       | sudo native | apt               | VS Code Insiders, from the apt repository of Microsoft
clickup        | apps       | sudo native | apt               | ClickUp desktop app, with an AppArmor profile for its sandbox
slack          | apps       | sudo native | apt               | Slack desktop app, from the apt repository of Slack
bruno          | apps       | sudo native | apt               | Bruno API client, from the apt repository of Bruno
git-defaults   | settings   |             | apt               | git: default branch main, push.autoSetupRemote, autocrlf input
node           | langs      |             | apt               | fnm and the newest Node LTS
bun            | langs      |             | apt               | bun
uv             | langs      |             | apt               | uv, and the newest Python as python and python3
rust           | langs      |             | apt               | rustup, the stable toolchain, rust-analyzer
sdkman         | langs      |             | apt               | SDKMAN, the Java version manager
java           | langs      |             | sdkman            | Temurin JDK ${JAVA_VERSIONS[*]} (the first is the default)
secrets        | claude     |             |                   | ~/.config/secrets.env for the agent tokens
claude         | claude     |             | apt               | Claude Code
claude-config  | claude     |             | secrets           | ~/.claude: CLAUDE.md, rules, agents, hooks, settings
agent-hooks    | claude     |             | claude-config bun | self-checks of the agent hooks, notes for missing tokens
claude-plugins | claude     |             | claude            | Claude Code plugins: ponytail, rust-analyzer-lsp, egm
ticket-flow    | claude     | off         | claude-config     | ticket flow: requirements loop, then implementation and review
starship       | terminal   |             | apt               | Starship prompt, with the no-nerd-font preset
awscli         | terminal   |             | apt               | AWS CLI v2 (aws), the official installer, in ~/.local
jetbrains      | apps       | native      | apt               | JetBrains Toolbox, only extracted: start it once for its menu entry
ghostty        | apps       | native      | apt               | Ghostty terminal, from a community AppImage; its menu entry
vscode-plugins | apps       | native      | vscode-insiders   | VS Code Insiders extensions: VSCODE_EXTENSIONS in setup.sh
projects-dir   | settings   | noupdate    |                   | ~/projects
shell-config   | terminal   | always      |                   | ~/.bashrc loads shell/bashrc: PATH, the tools, the tokens
wsl-networking | wsl        |             |                   | prints how to turn on mirrored networking
ssh-keys       | wsl        | off         |                   | copies the SSH keys of Windows (%USERPROFILE%\\.ssh) to ~/.ssh
"
GROUP_ORDER=(basics langs containers terminal claude apps wsl settings)   # the order in the menu and the help
declare -A GROUP_TITLE=(
  [basics]="Build basics"           [langs]="Languages and runtimes"   [containers]="Containers"
  [terminal]="Terminal and shell"   [claude]="Claude Code"             [wsl]="WSL integration"
  [settings]="Settings and folders" [apps]="Desktop apps"
)

ITEMS=()                                                 # the ids, in the order they run
declare -A I_GROUP=() I_FLAGS=() I_NEEDS=() I_LABEL=()
trim_var() { local -n v=$1; v="${v#"${v%%[![:space:]]*}"}"; v="${v%"${v##*[![:space:]]}"}"; }
while IFS='|' read -r _id _group _flags _needs _label; do
  trim_var _id
  [ -n "$_id" ] || continue
  trim_var _group; trim_var _flags; trim_var _needs; trim_var _label
  [ "$_group" != wsl ] || is_wsl || continue           # the WSL items only on WSL
  [[ " $_flags " != *" native "* ]] || ! is_wsl || continue   # the native items not on WSL
  ITEMS+=("$_id")
  I_GROUP[$_id]=$_group; I_FLAGS[$_id]=$_flags; I_NEEDS[$_id]=$_needs; I_LABEL[$_id]=$_label
done <<< "$ITEM_TABLE"
unset _id _group _flags _needs _label
_groups=()                                               # only the groups that have items left
for _g in "${GROUP_ORDER[@]}"; do [[ " ${I_GROUP[*]} " == *" $_g "* ]] && _groups+=("$_g"); done
GROUP_ORDER=("${_groups[@]}")
unset _g _groups

has_flag() { [[ " ${I_FLAGS[$1]} " == *" $2 "* ]]; }
needs_of() { local d; for d in ${I_NEEDS[$1]}; do has_flag "$d" always || printf '%s ' "$d"; done; }   # not the "always" ones

# ================================================================ selection
declare -A SEL=()                                        # SEL[<id>]=1: selected
declare -A DISABLED=()                                   # DISABLED[<id>]=1: --update cannot select it (not installed completely)
CHANGED=()                                               # the items that select_item selected besides the one asked for

select_item() {                                          # the item and the items it needs, except the READY and DISABLED ones
  local d
  SEL[$1]=1
  for d in ${I_NEEDS[$1]}; do
    if [ "${SEL[$d]:-0}" != 1 ] && [ "${READY[$d]:-0}" != 1 ] && [ "${DISABLED[$d]:-0}" != 1 ]; then
      CHANGED+=("$d"); select_item "$d"
    fi
  done
}

# needed_by <id>: prints the selected items that need the item, when it is not READY. Then it is locked:
# the menu does not unselect it.
needed_by() {
  local o
  [ "${READY[$1]:-0}" != 1 ] || return 0
  for o in "${ITEMS[@]}"; do
    if [ "${SEL[$o]:-0}" = 1 ] && [[ " ${I_NEEDS[$o]} " == *" $1 "* ]]; then printf '%s ' "$o"; fi
  done
}

unselect_item() {                                        # 1: an "always" item, 2: a selected item needs it
  if has_flag "$1" always; then return 1; fi
  [ -z "$(needed_by "$1")" ] || return 2
  SEL[$1]=0
}

# --uninstall: the reverse of select_item. An item that needs an uninstalled item stops working, so
# selecting an item also selects the items that need it, when --uninstall can remove them.
can_uninstall() { declare -F "uninstall_${1//-/_}" >/dev/null; }
uninstallable() { local id; for id in "${ITEMS[@]}"; do if can_uninstall "$id"; then printf '%s ' "$id"; fi; done; }
select_uninstall() {
  local o
  SEL[$1]=1
  for o in "${ITEMS[@]}"; do
    if [ "${SEL[$o]:-0}" != 1 ] && [[ " ${I_NEEDS[$o]} " == *" $1 "* ]] && can_uninstall "$o"; then
      CHANGED+=("$o"); select_uninstall "$o"
    fi
  done
}
uninstall_lock() { local d; for d in ${I_NEEDS[$1]}; do [ "${SEL[$d]:-0}" != 1 ] || printf '%s ' "$d"; done; }   # the selected items it needs
unselect_uninstall() {                                   # 2: it needs a selected item, so it must go too
  [ -z "$(uninstall_lock "$1")" ] || return 2
  SEL[$1]=0
}

fix_selection() {                                        # the "always" items, and the items that the selected ones need
  local id
  for id in "${ITEMS[@]}"; do
    if has_flag "$id" always; then SEL[$id]=1; fi
    if [ "${SEL[$id]:-0}" = 1 ]; then select_item "$id"; fi
  done
}

select_all()  { local id; for id in "${ITEMS[@]}"; do if [ "${DISABLED[$id]:-0}" = 1 ]; then SEL[$id]=0; else SEL[$id]=1; fi; done; }
select_none() { local id; for id in "${ITEMS[@]}"; do SEL[$id]=0; done; fix_selection; }

select_only() {                                          # $1: ids separated by commas
  local id ids=()
  [ -n "$1" ] || { echo "--only needs a list of items, for example: --only node,java" >&2; return 1; }
  select_none
  IFS=',' read -ra ids <<< "$1"
  for id in "${ids[@]}"; do
    [ -n "$id" ] || continue
    [ -n "${I_GROUP[$id]:-}" ] || { echo "unknown item: $id (bash setup.sh --help lists the items$(is_wsl || echo "; the WSL items exist only on WSL"))" >&2; return 1; }
    select_item "$id"
  done
}

# the choice of the last menu; the items that the file does not list (new items) get their default:
# selected, except the items with the "off" flag
load_selection() {
  local id value
  for id in "${ITEMS[@]}"; do
    if has_flag "$id" off; then SEL[$id]=0; else SEL[$id]=1; fi
  done
  if [ -f "$SELECTION_FILE" ]; then
    while IFS='=' read -r id value; do
      if [ -n "$id" ] && [ -n "${I_GROUP[$id]:-}" ]; then
        case "$value" in on) SEL[$id]=1 ;; off) SEL[$id]=0 ;; esac
      fi
    done < "$SELECTION_FILE"
  fi
  fix_selection
}

save_selection() {
  local id
  mkdir -p "$SETUP_DIR"
  for id in "${ITEMS[@]}"; do
    if [ "${SEL[$id]}" = 1 ]; then echo "$id=on"; else echo "$id=off"; fi
  done > "$SELECTION_FILE"
}

selected_items() { local id; for id in "${ITEMS[@]}"; do [ "${SEL[$id]}" != "$1" ] || printf '%s ' "$id"; done; }   # $1: 1 or 0
