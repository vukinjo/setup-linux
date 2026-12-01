# shellcheck shell=bash
# What the script prints: the help (bash install.sh) and the summary at the end of a run. install.sh
# loads this file. Installs nothing.

# ================================================================ help
usage() {
  local g id needs
  cat <<EOF
Dev machine setup for Ubuntu on WSL 2.

Usage:
  bash install.sh --install               choose the items in a menu, then install what is missing
  bash install.sh --update                choose the items in a menu, then install what is missing
                                          and update what is installed
  bash install.sh --install --all         all items, without the menu (also with --update)
  bash install.sh --install --only a,b    only these items and the items that they need, without the
                                          menu (also with --update), for example --only node,java
  bash install.sh [--help]                print this text and change nothing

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
        "$(has_flag "$id" always && echo ' [always]')$(has_flag "$id" off && echo ' [off by default]')" "${needs:+ [needs: ${needs% }]}"
    done
  done
  cat <<EOF

--update also runs apt-get upgrade, and the updater of each selected tool: fnm, bun upgrade,
uv self update, uv python upgrade and the newest Python, rustup update, sdk selfupdate and update,
claude update, the Claude plugin updates, and the Starship installer. It removes the Node versions
other than the default.
The output is also saved to $LOG_DIR/install-<date>-<time>.log (cleared when WSL restarts).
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
  if have fnm;    then echo "  node   $(fnm exec --using=default node -v 2>/dev/null)"; fi
  if have bun;    then echo "  bun    $(bun -v)"; fi
  if have uv;     then echo "  $(uv --version)"; fi
  if [ -x "$HOME/.local/bin/python3" ]; then echo "  $("$HOME/.local/bin/python3" --version) (Ubuntu: $(/usr/bin/python3 --version 2>&1))"; fi
  if have rustc;  then echo "  $(rustc --version)"; fi
  if have php;    then echo "  $(php -v | head -n 1)"; fi
  if have java;   then echo "  $(java -version 2>&1 | head -1)"; fi
  if have claude; then echo "  claude $(claude --version)"; fi
  if have starship; then echo "  $(starship --version | head -n 1)"; fi
  echo
  echo "Open a new shell (or run: source ~/.bashrc). Log: $LOG_FILE"
  return "$failed"
}
