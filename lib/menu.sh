# shellcheck shell=bash
# The menu: a full-screen checklist of the items, by group, in the terminal. setup.sh loads this file.
# Installs nothing.

# A full-screen checklist: the items by group. Selecting an item selects the items that it needs. An item
# that a selected item needs is locked ([#], dim): unselect the items that need it first. With --update, an
# item that is not installed completely is disabled ([-], dim). It uses the alternate screen of the terminal,
# so the terminal shows its old content again after the menu. With --uninstall, it is the reverse: an item
# that needs a selected item is locked, and an item without uninstall_<id> is disabled.
# $1: a message for the first screen.
# Returns 1 when you quit.
M_ROWS=()                                                # one per line of the list: "group:<group>" or an item id
M_TOP=0                                                  # the first row on the screen

menu_close() { printf '\033[?25h\033[?1049l'; stty echo 2>/dev/null; trap - INT TERM; }

menu_next() {                                            # $1: a row, $2: 1 or -1. Sets cur (of menu) to the next item row, or to $1
  local i=$(( $1 + $2 ))
  while [ "$i" -ge 0 ] && [ "$i" -lt "${#M_ROWS[@]}" ]; do
    if [[ ${M_ROWS[$i]} != group:* ]]; then cur=$i; return; fi
    i=$(( i + $2 ))
  done
  cur=$1
}

# No subshell for each row ($(...) forks): with many rows, the forks made each key press slow.
menu_draw() {                                            # $1: the current row, $2: the message
  local cur=$1 msg=$2 h w body i row line needs by bytext mark dim off out d sudo always verb=install n=0
  local -A by_of=()                                      # the selected items that need each item (needed_by)
  for row in "${ITEMS[@]}"; do
    [ "${SEL[$row]}" = 1 ] || continue
    for d in ${I_NEEDS[$row]}; do by_of[$d]+="$row "; done
  done
  read -r h w < <(stty size </dev/tty 2>/dev/null) || true
  [[ ${h:-} =~ ^[0-9]+$ ]] && [ "$h" -gt 0 ] || h=24
  [[ ${w:-} =~ ^[0-9]+$ ]] && [ "$w" -gt 0 ] || w=80
  body=$(( h - 4 )); [ "$body" -ge 3 ] || body=3
  # keep the current row on the screen, with the title of its group when it is the first item
  if [ "$cur" -lt "$M_TOP" ]; then M_TOP=$cur; fi
  if [[ ${M_ROWS[cur - 1]} == group:* ]] && [ "$(( cur - 1 ))" -lt "$M_TOP" ]; then M_TOP=$(( cur - 1 )); fi
  if [ "$cur" -ge $(( M_TOP + body )) ]; then M_TOP=$(( cur - body + 1 )); fi
  for row in "${ITEMS[@]}"; do [ "${SEL[$row]}" != 1 ] || n=$(( n + 1 )); done
  if updating; then verb=update; elif uninstalling; then verb=uninstall; fi
  printf -v out '\033[H\033[1mSelect what to %s\033[0m (%d of %d selected)\033[K\n' "$verb" "$n" "${#ITEMS[@]}"
  if uninstalling; then
    out+=$'\033[2m↑↓ move   space select   n none   enter start   q quit   [#] needs a selected item\033[0m\033[K\n'
  else
    out+=$'\033[2m↑↓ move   space select   a all   n none   enter start   q quit   [#] needed\033[0m\033[K\n'
  fi
  for (( i = M_TOP; i < M_TOP + body; i++ )); do
    row=${M_ROWS[i]:-}
    if [ -z "$row" ]; then
      out+=$'\033[K\n'
    elif [[ $row == group:* ]]; then
      out+=$'\033[1;34m'"${GROUP_TITLE[${row#group:}]}"$'\033[0m\033[K\n'
    else
      needs=""; for d in ${I_NEEDS[$row]}; do has_flag "$d" always || needs+="$d "; done   # as needs_of
      sudo=""; always=""
      if has_flag "$row" sudo; then sudo=sudo; fi
      if has_flag "$row" always; then always=" (always)"; fi
      by=""; mark=" "; dim=""; off=""
      if [ "${DISABLED[$row]:-0}" = 1 ]; then
        mark="-"; dim=$'\033[2m'; off=" (not installed)"   # --update: not installed completely
        if uninstalling; then off=" (cannot be uninstalled)"; fi
      elif [ "${SEL[$row]}" = 1 ]; then
        mark=x
        if uninstalling; then
          for d in ${I_NEEDS[$row]}; do [ "${SEL[$d]:-0}" != 1 ] || by+="$d "; done   # as uninstall_lock
        elif [ -z "$always" ] && [ "${READY[$row]:-0}" != 1 ]; then by=${by_of[$row]:-}; fi   # as needed_by
        if [ -n "$by" ]; then mark="#"; dim=$'\033[2m'; fi       # locked
      fi
      bytext=""; if [ -n "$by" ] && ! uninstalling; then bytext=" (needed by: ${by% })"; fi   # uninstall: "needs" names them
      printf -v line '[%s] %-15s %-5s%s%s%s%s%s' "$mark" "$row" "$sudo" "${I_LABEL[$row]}" "$off" \
        "$always" "$bytext" "${needs:+ (needs: ${needs% })}"
      line=${line:0:$(( w - 3 ))}
      if [ -n "$sudo" ]; then line="${line:0:20}"$'\033[33m'"${line:20:4}"$'\033[39m'"${line:24}"; fi   # yellow; 39: keeps dim and reverse
      if [ -n "$always" ]; then line="${line:0:4}"$'\033[36m'"${line:4:15}"$'\033[39m'"${line:19}"; fi   # the id cyan
      if [ "$i" = "$cur" ]; then out+=$'\033[7m'"$dim> $line"$'\033[0m\033[K\n'; else out+="$dim  $line"$'\033[0m\033[K\n'; fi
    fi
  done
  out+=$'\n\033[33m'"${msg:0:$(( w - 1 ))}"$'\033[0m\033[K\033[J'
  printf '%s' "$out"
}

menu() {
  local cur key rest id msg="${1:-}" g
  M_ROWS=(); M_TOP=0
  for g in "${GROUP_ORDER[@]}"; do
    M_ROWS+=("group:$g")
    for id in "${ITEMS[@]}"; do if [ "${I_GROUP[$id]}" = "$g" ]; then M_ROWS+=("$id"); fi; done
  done
  menu_next -1 1
  trap 'menu_close; echo "quit: nothing changed"; exit 130' INT TERM
  printf '\033[?1049h\033[?25l'                          # the alternate screen, no cursor
  while :; do
    if ! read -t 0; then menu_draw "$cur" "$msg"; msg=""; fi   # keys that wait (a held arrow key): move first, draw once
    IFS= read -rsn1 key || { menu_close; return 1; }
    if [ "$key" = $'\033' ]; then rest=""; IFS= read -rsn2 -t 0.05 rest || true; key+=$rest; fi
    case $key in
      $'\033[A'|$'\033OA'|k) menu_next "$cur" -1 ;;
      $'\033[B'|$'\033OB'|j) menu_next "$cur" 1 ;;
      ' ')
        id=${M_ROWS[cur]}
        CHANGED=()
        if [ "${DISABLED[$id]:-0}" = 1 ] && uninstalling; then
          msg="$id cannot be uninstalled: only $(uninstallable | sed 's/ $//') can"
        elif [ "${DISABLED[$id]:-0}" = 1 ]; then
          msg="$id is not installed completely: bash setup.sh --install-missing --only $id installs it"
        elif uninstalling && [ "${SEL[$id]}" = 1 ]; then
          unselect_uninstall "$id" || msg="$id needs $(uninstall_lock "$id" | sed 's/ $//'), which you uninstall: unselect that first"
        elif uninstalling; then
          select_uninstall "$id"
          if [ "${#CHANGED[@]}" -gt 0 ]; then msg="also selected: ${CHANGED[*]} (it needs $id)"; fi
        elif [ "${SEL[$id]}" = 1 ]; then
          unselect_item "$id"
          case $? in
            1) msg="$id is always installed: other items need it" ;;
            2) msg="$id is needed by $(needed_by "$id" | sed 's/ $//'): unselect that first" ;;
          esac
        else
          select_item "$id"
          if [ "${#CHANGED[@]}" -gt 0 ]; then msg="also selected: ${CHANGED[*]} ($id needs it)"; fi
        fi ;;
      a|A) if uninstalling; then msg="uninstall has no 'all': select the items one by one"; else select_all; msg="all items selected"; fi ;;
      n|N) if uninstalling; then for id in "${ITEMS[@]}"; do SEL[$id]=0; done; msg="nothing selected"
           else select_none; msg="only the items that are always installed"; fi ;;
      '')  break ;;                                      # Enter
      q|Q) menu_close; return 1 ;;
    esac
  done
  menu_close
}
