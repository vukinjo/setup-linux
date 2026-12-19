# shellcheck shell=bash
# The helpers that all files use, run_step, which runs one item, and run_check, which checks one item
# (--check). setup.sh loads this file.
# Installs nothing.

# ================================================================ helpers
UPDATE=0
have()     { command -v "$1" >/dev/null 2>&1; }
updating() { [ "$UPDATE" = 1 ]; }
# WSL, not native Linux or a container (a container on WSL has the WSL kernel, but not these two).
# SETUP_WSL=1: act as on WSL (the test container).
is_wsl()   { [ "${SETUP_WSL:-}" = 1 ] || [ -e /run/WSL ] || [ -n "${WSL_DISTRO_NAME:-}" ]; }
# fd 3: the visible output. run_step hides the output of a step unless it fails; a step writes to fd 3
# what I must see also when it succeeds. setup.sh points it to the terminal and the log.
exec 3>&1
step()     { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
warn()     { printf '\033[1;33m%s\033[0m\n' "$*" >&3; }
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
SPIN=0                                                   # 1: setup.sh opened fd 4 on the terminal
SPIN_PID=""
# spin_start, spin_stop: a spinner and the seconds that the step runs, at the start of the line on fd 4.
# The frame ends with \r, so a note on fd 3 writes over it.
spin_start() {
  [ "$SPIN" = 1 ] || return 0
  ( start=$SECONDS i=0 c='|/-\'
    sleep 0.3                                            # after the header (tee is a bit late); none for quick steps
    while kill -0 $$ 2>/dev/null; do
      printf '\r%s %ss\r' "${c:i++%4:1}" "$((SECONDS - start))"
      sleep 0.2
    done ) >&4 2>/dev/null &
  SPIN_PID=$!
}
spin_stop() {
  [ -n "$SPIN_PID" ] || return 0
  kill "$SPIN_PID" 2>/dev/null; wait "$SPIN_PID" 2>/dev/null
  SPIN_PID=""
  printf '\r\033[K' >&4                                  # clear the frame
}
declare -A STATUS=()
declare -A READY=()                                      # READY[<id>]=1: installed completely (--install-missing), need not run
STEPS=()

# run_step <name> <function> [<step it needs>...]
# Runs the function in a subshell with "exit on error", so a failure ends only this step. A step that it
# needs must succeed in this run, or not run and be READY. The output of the step goes only to the log,
# unless the step fails: then it is shown too. Its fd 3 (warn) is always shown.
run_step() {
  local name=$1 fn=$2 dep rc out
  shift 2
  STEPS+=("$name")
  for dep in "$@"; do
    if [ "${STATUS[$dep]:-}" != ok ] && { [ -n "${STATUS[$dep]:-}" ] || [ "${READY[$dep]:-0}" != 1 ]; }; then
      STATUS[$name]="skipped: needs $dep"
      step "$name: skipped, because $dep did not succeed"
      return 0
    fi
  done
  step "$name"
  out="$(mktemp)"
  spin_start
  ( set -e; "$fn" ) >"$out" 2>&1
  rc=$?
  spin_stop
  if [ "$rc" = 0 ]; then
    STATUS[$name]=ok
    cat "$out" >> "$LOG_FILE"
  else
    STATUS[$name]="FAILED (exit $rc)"
    cat "$out"                                           # shown, and logged by the tee of setup.sh
    printf '\033[1;31m!! %s failed (exit %s); continuing with the next step\033[0m\n' "$name" "$rc"
  fi
  rm -f "$out"
}

# ================================================================ check (--check)
# check_<id> looks at what the item installs and changes nothing. It adds each part that is not there to
# MISSING, and can put a short note in NOTE (for example a part it could not check).
MISSING=()
NOTE=""
miss()      { MISSING+=("$1"); }
need_cmd()  { local c; for c in "$@"; do have "$c" || miss "$c"; done; }
need_file() { [ -f "$1" ] || miss "${1/#"$HOME"/\~}"; }
need_pkg() {                                             # apt packages, installed (not only their config)
  local p
  for p in "$@"; do
    [ "$(dpkg-query -W -f='${Status}' "$p" 2>/dev/null)" = "install ok installed" ] || miss "$p"
  done
}

declare -A CHECK=() CHECK_NOTE=()                        # per item: the missing parts (empty: all there), the note

run_check() {                                            # $1: the item
  local m list=""
  MISSING=(); NOTE=""
  "check_${1//-/_}"
  for m in "${MISSING[@]}"; do list+="${list:+, }$m"; done
  CHECK[$1]=$list
  CHECK_NOTE[$1]=$NOTE
}
