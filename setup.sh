#!/usr/bin/env bash
# Dev machine bootstrap for Ubuntu on WSL 2. Safe to re-run: skips what is installed.
#   bash setup.sh --install                   choose the items in a menu, install what is missing
#   bash setup.sh --update                    choose the installed items in a menu, update them (the
#                                             items that are not installed completely are disabled)
#   bash setup.sh --install --all             all items, no menu (also with --update)
#   bash setup.sh --install --only a,b        these items and the items they need, no menu
#   bash setup.sh --check                     show what is installed and what is missing, change nothing
#                                             (also with --all or --only)
#   bash setup.sh --install-missing           the menu with only the items that are not installed
#                                             completely selected, then install them (also with --all
#                                             or --only, without the menu)
#   bash setup.sh --uninstall                 choose the items in a menu, remove them with their settings
#                                             and data (also with --only, and --yes without a terminal)
#   bash setup.sh [--help]                    print what the script does, change nothing
# Each item runs on its own: a failed item does not stop the others, but an item that needs it is
# skipped. The summary at the end lists the result of each item.
# This file has the settings and main(). It loads the other files:
#   lib/common.sh   the helpers, and run_step, which runs one item
#   lib/items.sh    ITEM_TABLE: the items, their groups and what they need; the selection
#   lib/menu.sh     the menu
#   lib/output.sh   the help, the summary and the report of --check
#   steps/*.sh      step_<id> for each item, one file for each group of the menu
set -uo pipefail
shopt -s inherit_errexit

# ================================================================ settings
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOG_DIR="${TMPDIR:-/tmp}/setup-linux-$USER"   # temp folder: cleared when WSL restarts
LOG_FILE="$LOG_DIR/install-$(date +%Y%m%d-%H%M%S).log"
SECRETS_FILE="$HOME/.config/secrets.env"
SETUP_DIR="$HOME/.config/setup-linux"   # the copy of shell/bashrc, and env.d/ with the files written on each run
SELECTION_FILE="$SETUP_DIR/selection"   # the items chosen in the menu: one "<item>=on" or "<item>=off" per line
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
VSCODE_EXTENSIONS=(                 # the vscode-plugins item installs them in VS Code Insiders (not on WSL)
  anthropic.claude-code
  ms-vscode-remote.vscode-remote-extensionpack
  k--kato.intellij-idea-keybindings
  rust-lang.rust-analyzer
)
# where the tools install themselves, so later steps and the summary find them
export PATH="$HOME/.local/bin:$HOME/.local/share/fnm:$HOME/.bun/bin:$HOME/.cargo/bin:$HOME/.sdkman/candidates/java/current/bin:$PATH"

# ================================================================ the other files
if [ ! -f "$SCRIPT_DIR/lib/common.sh" ] || [ ! -d "$SCRIPT_DIR/steps" ]; then
  echo "lib/ and steps/ are missing next to setup.sh: run it from a clone of the repository" >&2
  exit 1
fi
for f in "$SCRIPT_DIR"/lib/*.sh "$SCRIPT_DIR"/steps/*.sh; do . "$f"; done   # after the settings: items.sh reads JAVA_VERSIONS
unset f

# ================================================================ main
end_sudo() {                                             # after the last item with sudo
  if updating && [ "${SEL[apt]:-0}" = 1 ]; then run_step apt-upgrade step_apt_upgrade apt; fi
  sudo -k                                                # drop sudo; everything after this runs as you
}

# --check: $1 all, only or empty (the saved choice), $2 the items of --only. No menu, no sudo, no log.
check() {
  local id
  case "$1" in
    all)  select_all ;;
    only) select_only "$2" || return 1 ;;
    *)    load_selection ;;
  esac
  for id in "${ITEMS[@]}"; do
    if [ -z "$1" ] || [ "${SEL[$id]}" = 1 ]; then run_check "$id"; fi
  done
  check_report "$([ -n "$1" ] && echo 1 || echo 0)"
}

# --install-missing: keeps only the selected items that are not installed completely. An item that is
# installed completely is READY: select_item does not select it, and the items that need it run without
# it. Returns 1 when none is missing.
select_missing() {
  local id ids=()
  for id in "${ITEMS[@]}"; do
    run_check "$id"
    if [ -z "${CHECK[$id]}" ]; then READY[$id]=1
    elif [ "${SEL[$id]}" = 1 ]; then ids+=("$id")
    fi
  done
  for id in "${ITEMS[@]}"; do SEL[$id]=0; done
  for id in "${ids[@]}"; do select_item "$id"; done
  [ "${#ids[@]}" -gt 0 ] || return 1
  echo "missing: ${ids[*]}"
}

# --update: updates only the items that are installed completely. They are READY: the items that need
# them run without them. The other items are DISABLED (--install-missing installs them), except the
# "always" items. The "noupdate" items are left out. $1: only (--only) or empty (all the installed
# items), $2: the items of --only.
select_update() {
  local id bad=() keep=()
  for id in "${ITEMS[@]}"; do
    run_check "$id"
    if [ -z "${CHECK[$id]}" ]; then READY[$id]=1
    elif ! has_flag "$id" always; then DISABLED[$id]=1
    fi
    has_flag "$id" noupdate || keep+=("$id")
  done
  ITEMS=("${keep[@]}")                                   # the menu and the run do not show the "noupdate" items
  if [ "$1" != only ]; then select_all; return 0; fi
  select_only "$2" || return 1
  for id in ${2//,/ }; do
    if has_flag "$id" noupdate; then echo "$id has nothing to update: --update does not run it" >&2; return 1; fi
  done
  for id in "${ITEMS[@]}"; do
    if [ "${SEL[$id]}" = 1 ] && [ "${DISABLED[$id]:-0}" = 1 ]; then bad+=("$id"); fi
  done
  [ "${#bad[@]}" -eq 0 ] && return 0
  echo "not installed completely, so --update does not update: ${bad[*]} (bash setup.sh --install-missing --only $(IFS=,; echo "${bad[*]}") installs them)" >&2
  return 1
}

# --uninstall: removes the selected items, the items that need them, and their settings and data
# (data_<id>). Only the items with an uninstall_<id> function. $1: only (--only) or empty (the menu), $2: the
# items of --only, $3: 1 for --yes (no question). A removed item is set to off in the saved choice.
uninstall() {
  local id o d p i answer ids=() paths=()
  [ -n "$(uninstallable)" ] || { echo "no item can be uninstalled here$(is_wsl && echo ": ghostty is not on WSL")" >&2; return 1; }
  for id in "${ITEMS[@]}"; do SEL[$id]=0; can_uninstall "$id" || DISABLED[$id]=1; done
  CHANGED=()
  if [ "$1" = only ]; then
    [ -n "$2" ] || { echo "--only needs a list of items, for example: --uninstall --only ghostty,slack" >&2; return 1; }
    IFS=',' read -ra ids <<< "$2"
    for id in "${ids[@]}"; do
      [ -n "$id" ] || continue
      [ -n "${I_GROUP[$id]:-}" ] || { echo "unknown item: $id (bash setup.sh --help lists the items)" >&2; return 1; }
      can_uninstall "$id" || { echo "$id cannot be uninstalled: only $(uninstallable | sed 's/ $//') can" >&2; return 1; }
      select_uninstall "$id"
    done
    if [ "${#CHANGED[@]}" -gt 0 ]; then echo "also uninstalls: ${CHANGED[*]} (they need an item of --only)"; fi
  elif [ -t 0 ] && [ -t 1 ]; then
    menu "select what to remove, with its settings and data; [-] cannot be uninstalled" || { echo "quit: nothing changed"; return 0; }
  else
    echo "--uninstall needs --only without a terminal, for example: --uninstall --only ghostty --yes" >&2; return 1
  fi
  ids=(); for id in "${ITEMS[@]}"; do [ "${SEL[$id]}" != 1 ] || ids+=("$id"); done
  [ "${#ids[@]}" -gt 0 ] || { echo "nothing selected: nothing changed"; return 0; }

  echo "uninstall: ${ids[*]}"
  for id in "${ids[@]}"; do
    while IFS= read -r p; do
      if [ -n "$p" ] && { [ -e "$p" ] || [ -L "$p" ]; }; then paths+=("  ${p/#"$HOME"/\~} ($id)"); fi
    done < <(data_of "$id")
  done
  if [ "${#paths[@]}" -gt 0 ]; then echo "and delete their settings and data:"; printf '%s\n' "${paths[@]}"; fi
  for o in "${ITEMS[@]}"; do                             # an installed item that stays, but needs a removed one
    [ "${SEL[$o]}" != 1 ] || continue
    for d in ${I_NEEDS[$o]}; do
      if [ "${SEL[$d]}" = 1 ]; then run_check "$o"; [ -n "${CHECK[$o]}" ] || warn "note: $o stays installed, but it needs $d: it can stop working"; fi
    done
  done
  if [ "$3" != 1 ]; then
    if [ -t 0 ]; then
      read -rp "Uninstall them? This cannot be undone. [y/N] " answer
      [[ $answer == [yY]* ]] || { echo "nothing changed"; return 0; }
    else
      echo "add --yes to uninstall without a terminal" >&2; return 1
    fi
  fi

  mkdir -p -m 700 "$LOG_DIR"
  exec > >(tee -a "$LOG_FILE") 2>&1
  echo "logging to $LOG_FILE"
  for (( i = ${#ITEMS[@]} - 1; i >= 0; i-- )); do         # reverse order: an item before the items that it needs
    id=${ITEMS[i]}
    [ "${SEL[$id]}" = 1 ] || continue
    UNINSTALL_ID=$id
    run_step "$id" uninstall_item
    if [ "${STATUS[$id]}" = ok ]; then selection_off "$id"; fi
  done
  sudo -k
  summary
}

uninstall_item() {                                       # UNINSTALL_ID: the item; uninstall_<id>, then its data_<id>
  local p
  "uninstall_${UNINSTALL_ID//-/_}"
  while IFS= read -r p; do
    if [ -n "$p" ] && { [ -e "$p" ] || [ -L "$p" ]; }; then rm -rf "$p"; echo "deleted $p"; fi
  done < <(data_of "$UNINSTALL_ID")
}

selection_off() {                                        # $1 off in the saved choice, so --install does not install it again
  mkdir -p "$SETUP_DIR"
  if [ -f "$SELECTION_FILE" ] && grep -q "^$1=" "$SELECTION_FILE"; then sed -i "s/^$1=.*/$1=off/" "$SELECTION_FILE"
  else echo "$1=off" >> "$SELECTION_FILE"; fi
}

main() {
  local mode="" choose="" only="" missing=0 save=0 id sudo_done=0 msg yes=0
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --install) mode=install ;;
      --update)  mode=update; UPDATE=1 ;;
      --check)   mode=check ;;
      --uninstall) mode=uninstall; UNINSTALL=1 ;;
      --yes)     yes=1 ;;
      --install-missing) mode=install; missing=1 ;;
      --all)     choose=all ;;
      --only)    choose=only; only="${2:-}"; shift || true ;;
      --only=*)  choose=only; only="${1#--only=}" ;;
      -h|--help) usage; return 0 ;;
      *) echo "unknown option: $1" >&2; echo >&2; usage >&2; return 1 ;;
    esac
    shift || true
  done
  if [ -z "$mode" ]; then
    if [ -n "$choose" ]; then echo "--all and --only need --install, --update, --uninstall or --check" >&2; return 1; fi
    usage; return 0
  fi
  if [ "$missing" = 1 ] && updating; then echo "--install-missing does not work with --update" >&2; return 1; fi
  if uninstalling && [ "$mode" != uninstall ]; then echo "--uninstall does not work with --install, --update or --check" >&2; return 1; fi
  if uninstalling && [ "$choose" = all ]; then echo "--uninstall has no --all: name the items with --only, or choose them in the menu" >&2; return 1; fi
  if [ "$yes" = 1 ] && ! uninstalling; then echo "--yes goes only with --uninstall" >&2; return 1; fi
  if [ "$(id -u)" -eq 0 ]; then
    echo "Run this as your normal user (bash setup.sh --install), not with sudo." >&2
    return 1
  fi

  if [ "$mode" = check ]; then check "$choose" "$only"; return; fi
  if [ "$mode" = uninstall ]; then uninstall "$choose" "$only" "$yes"; return; fi

  if updating; then
    select_update "$choose" "$only" || return 1                    # a one-time choice: the saved choice stays
  else
    case "$choose" in
      all)  select_all; save=1 ;;
      only) select_only "$only" || return 1 ;;           # a one-time choice: the saved choice stays
      *)    load_selection ;;
    esac
  fi
  if [ "$missing" = 1 ]; then
    select_missing || { echo "nothing is missing: all selected items are installed"; return 0; }
  fi
  if [ -z "$choose" ] && [ -t 0 ] && [ -t 1 ]; then
    if updating; then msg="selected: the installed items; [-] not installed completely (--install-missing --only <id>)"
    elif [ "$missing" = 1 ]; then msg="selected: only the items that are not installed completely"
    else msg=""; fi
    menu "$msg" || { echo "quit: nothing changed"; return 0; }
    save=1
  fi
  if [ "$save" = 1 ] && [ "$missing" = 0 ] && ! updating; then save_selection; fi   # --install-missing, --update: one-time

  mkdir -p -m 700 "$LOG_DIR"                             # only you can read the logs
  exec > >(tee -a "$LOG_FILE") 2>&1                      # everything below also goes to the log
  echo "logging to $LOG_FILE"
  echo "selected: $(selected_items 1)"

  for id in "${ITEMS[@]}"; do
    if [ "$sudo_done" = 0 ] && ! has_flag "$id" sudo; then end_sudo; sudo_done=1; fi
    [ "${SEL[$id]}" = 1 ] || continue
    run_step "$id" "step_${id//-/_}" ${I_NEEDS[$id]}
  done
  [ "$sudo_done" = 1 ] || end_sudo
  summary
}

[ -n "${SETUP_SH_NO_MAIN:-}" ] || main "$@"    # SETUP_SH_NO_MAIN=1: load the functions only (for tests)
