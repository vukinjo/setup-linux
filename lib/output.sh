# shellcheck shell=bash
# What the script prints: the help (bash setup.sh), the summary at the end of a run, and the report of
# --check. setup.sh loads this file. Installs nothing.

# ================================================================ help
usage() {
  local g id needs
  cat <<EOF
Dev machine setup for Ubuntu on WSL 2.$(is_wsl || printf '\nNot on WSL: the WSL integration items are left out.')

Usage:
  bash setup.sh --install                 choose the items in a menu, then install what is missing
  bash setup.sh --update                  choose the installed items in a menu, then update them; the
                                          items that are not installed completely are disabled
  bash setup.sh --install --all           all items, without the menu (with --update: all installed)
  bash setup.sh --install --only a,b      only these items and the items that they need, without the
                                          menu (also with --update), for example --only node,java
  bash setup.sh --check                   show what is installed and what is missing, without the menu,
                                          and change nothing (also with --all or --only)
  bash setup.sh --install-missing         the menu with only the items that are not installed completely
                                          selected, then install them (also with --all or --only,
                                          without the menu)
  bash setup.sh [--help]                  print this text and change nothing

The menu starts with the choice of the last menu ($SELECTION_FILE). Items that are not in that
choice (all items on the first run) are selected, except the items marked [off by default].
Without a terminal (for example in a container build), and without --all or --only, the script installs
that choice without the menu. A failed item does not stop the others. An item is skipped when an item
that it needs failed. The items with sudo run first, so the script asks for the password one time.

Items, by group:
EOF
  for g in "${GROUP_ORDER[@]}"; do
    printf '  %s\n' "${GROUP_TITLE[$g]}"
    for id in "${ITEMS[@]}"; do
      [ "${I_GROUP[$id]}" = "$g" ] || continue
      needs="$(needs_of "$id")"
      printf '    %-15s %s%s%s%s\n' "$id" "${I_LABEL[$id]}" "$(has_flag "$id" sudo && echo ' [sudo]')" \
        "$(has_flag "$id" always && echo ' [always]')$(has_flag "$id" off && echo ' [off by default]')$(has_flag "$id" noupdate && echo ' [no update]')" "${needs:+ [needs: ${needs% }]}"
    done
  done
  cat <<EOF

--update also runs apt-get upgrade, and the updater of each selected tool: fnm, bun upgrade --stable,
uv self update, uv python upgrade and the newest Python, rustup update, sdk selfupdate and update,
claude update, the Claude plugin updates, the Starship installer, the VS Code extension updates, and
the ClickUp download. It removes the Node versions other than the default.
--update leaves out the items marked [no update]: they have nothing to update.
Each item shows only its notes, and its full output when it fails. The full output of all items is
saved to $LOG_DIR/install-<date>-<time>.log (cleared when WSL restarts).
--install-missing does not change the saved choice. It selects the items of the saved choice (or of
--all, --only) that --check shows as missing, and the missing items that they need. An item that they
need and that is installed completely does not run again.
--check needs no sudo and writes no log. It checks all items and marks the items that are not in the
saved choice. Exit code 1: an item of the choice (or of --all, --only) is not installed completely.
EOF
}

# ================================================================ summary
summary() {
  local name status failed=0 unselected
  step "summary"
  for name in "${STEPS[@]}"; do
    status="${STATUS[$name]}"
    case "$status" in
      ok)      printf '  \033[32m%-16s ok\033[0m\n' "$name" ;;
      FAILED*) printf '  \033[31m%-16s %s\033[0m\n' "$name" "$status"; failed=1 ;;
      *)       printf '  \033[33m%-16s %s\033[0m\n' "$name" "$status" ;;
    esac
  done
  unselected="$(selected_items 0)"
  if [ -n "$unselected" ]; then printf '  \033[2mnot selected: %s\033[0m\n' "${unselected% }"; fi
  echo
  versions
  echo
  echo "Open a new shell (or run: source ~/.bashrc). Log: $LOG_FILE"
  return "$failed"
}

# read_versions <array>: puts the version of each installed tool into the associative array, by name.
# Java: one entry for each JDK of the java step ("java 26"), because an update installs a new build of each.
# shellcheck disable=SC2154  # "into" is a nameref to an associative array: its keys are names, not variables
read_versions() {
  local -n into=$1
  local line
  into=()
  if have fnm;    then into[node]="$(fnm exec --using=default node -v 2>/dev/null)"; fi
  if have bun;    then into[bun]="$(bun -v)"; fi
  if have uv;     then into[uv]="$(uv --version | cut -d' ' -f2)"; fi
  if [ -x "$HOME/.local/bin/python3" ]; then into[python]="$("$HOME/.local/bin/python3" --version | cut -d' ' -f2) (Ubuntu: $(/usr/bin/python3 --version 2>&1 | cut -d' ' -f2))"; fi
  if have rustc;  then into[rust]="$(rustc --version | cut -d' ' -f2)"; fi
  if have php;    then into[php]="$(php -v | head -n 1 | cut -d' ' -f2)"; fi
  if [ -f "$SETUP_DIR/env.d/java.sh" ]; then
    while IFS= read -r line; do
      if [[ $line =~ JAVA_HOME_([0-9]+)=\"(.*)\" ]]; then into["java ${BASH_REMATCH[1]}"]="${BASH_REMATCH[2]##*/}"; fi
    done < "$SETUP_DIR/env.d/java.sh"
  elif have java; then into[java]="$(java -version 2>&1 | head -n 1 | cut -d'"' -f2)"; fi
  if have claude; then into[claude]="$(claude --version | cut -d' ' -f1)"; fi
  if have starship; then into[starship]="$(starship --version | head -n 1 | cut -d' ' -f2)"; fi
}

declare -A VERSIONS_BEFORE=()                            # read_versions before the steps (setup.sh); empty: --check
versions() {                                             # the versions of the installed tools; marks the changes of this run
  local -A now=()
  local name names
  read_versions now
  mapfile -t names < <(printf '%s\n' node bun uv python rust php; printf '%s\n' "${!now[@]}" | grep '^java' | sort -V; printf '%s\n' claude starship)
  for name in "${names[@]}"; do
    [ -n "${now[$name]:-}" ] || continue
    printf '  %-9s %s' "$name" "${now[$name]}"
    if [ "${#VERSIONS_BEFORE[@]}" -gt 0 ] && [ "${VERSIONS_BEFORE[$name]:-}" != "${now[$name]}" ]; then
      if [ -n "${VERSIONS_BEFORE[$name]:-}" ]; then printf ' \033[1;33m(was %s)\033[0m' "${VERSIONS_BEFORE[$name]}"
      else printf ' \033[1;33m(new)\033[0m'; fi
    fi
    echo
  done
}

# ================================================================ check report
# check_report <only>: the result of run_check for each item, by group. <only> 1: only the selected items
# (--all, --only), 0: all items, the items that are not selected marked. Returns 1 when a selected item
# is not installed completely.
check_report() {
  local only=$1 g id status color title missing=0
  printf '\033[1mWhat is installed\033[0m (changes nothing)\n'
  for g in "${GROUP_ORDER[@]}"; do
    title=${GROUP_TITLE[$g]}
    for id in "${ITEMS[@]}"; do
      [ "${I_GROUP[$id]}" = "$g" ] || continue
      [ "$only" = 0 ] || [ "${SEL[$id]}" = 1 ] || continue
      if [ -n "$title" ]; then printf '\n\033[1;34m%s\033[0m\n' "$title"; title=""; fi   # only for a group with items
      if [ -z "${CHECK[$id]}" ]; then status=ok; color=32
      else status="missing: ${CHECK[$id]}"; color=31
      fi
      if [ "${SEL[$id]}" != 1 ]; then
        status+=" (not selected)"; color=2
      elif [ -n "${CHECK[$id]}" ]; then
        missing=1
      fi
      printf '  \033[%sm%-16s %s\033[0m' "$color" "$id" "$status"
      if [ -n "${CHECK_NOTE[$id]}" ]; then printf ' \033[33m(%s)\033[0m' "${CHECK_NOTE[$id]}"; fi
      echo
    done
  done
  echo
  versions
  echo
  if [ "$missing" = 0 ]; then
    printf '\033[32mall selected items are installed\033[0m\n'
  else
    echo "To install what is missing, run the same command with --install-missing in place of --check."
  fi
  return "$missing"
}
