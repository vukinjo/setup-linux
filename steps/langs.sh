# shellcheck shell=bash
# Group "Languages and runtimes": the version managers and the newest versions. setup.sh loads this file.
# Installs (as you, no sudo, except php):
#   php     PHP from the Ubuntu repository (apt, sudo; not a PPA): php-cli and the extensions curl,
#           mbstring, xml, zip, intl and sqlite3. The version is the one of this Ubuntu release, for
#           example 8.5 on Ubuntu 26.04. --update gets its patch releases with apt-get upgrade.
#   node    fnm in ~/.local/share/fnm, the newest Node LTS as the default; --update removes the other
#           Node versions
#   bun     bun in ~/.bun
#   uv      uv in ~/.local/bin, and the newest stable Python as python and python3 in ~/.local/bin
#           (Ubuntu's /usr/bin/python3 stays as it is)
#   rust    rustup, the stable toolchain (rustc, cargo) and rust-analyzer, in ~/.cargo and ~/.rustup
#   sdkman  SDKMAN in ~/.sdkman, with its native commands
#   java    the newest Temurin JDK of each version in JAVA_VERSIONS (setup.sh), with SDKMAN; the first
#           is the default; ~/.config/setup-linux/env.d/java.sh with JAVA_HOME_<version>

# php-cli, not php: the php package also installs Apache and its PHP module
step_php() {
  sudo apt-get install -y php-cli php-curl php-mbstring php-xml php-zip php-intl php-sqlite3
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
    # --stable: also leaves a canary build. If the upgrade fails, the installer downloads the newest stable bun.
    bun upgrade --stable || curl -fsSL https://bun.sh/install | bash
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
    # "sdk home" fails if not installed. "n": no new default; "sdk default" below sets it. The config of
    # sdkman (sdkman_auto_answer=false) overrides the variable that load_sdkman sets, so sdk asks.
    run_sdk home java "$id" >/dev/null 2>&1 || run_sdk install java "$id" <<< n
    home="$(run_sdk home java "$id")"
    lines+=("export JAVA_HOME_$v=\"$home\"")
  done
  run_sdk default java "$default"
  mkdir -p "$SETUP_DIR/env.d"
  printf '%s\n' "# written by setup.sh (java step) on each run: the folder of each JDK" "${lines[@]}" > "$SETUP_DIR/env.d/java.sh"
}

check_php() { need_pkg php-cli php-curl php-mbstring php-xml php-zip php-intl php-sqlite3; }

check_node() {
  need_cmd fnm
  if have fnm && [[ $(fnm list 2>/dev/null) != *default* ]]; then miss "a default Node version"; fi
}

check_bun() { need_cmd bun; }

check_uv() {
  need_cmd uv
  [ -x "$HOME/.local/bin/python3" ] || miss "uv's Python in ~/.local/bin"
}

check_rust() {
  need_cmd rustup cargo rustc
  have rustup || return 0
  [[ $(rustup default 2>/dev/null) == stable* ]] || miss "stable as the default toolchain"
  [[ $(rustup component list --installed 2>/dev/null) == *rust-analyzer* ]] || miss "rust-analyzer"
}

check_sdkman() {
  need_file "$HOME/.sdkman/bin/sdkman-init.sh"
  grep -qx 'sdkman_native_enable=true' "$HOME/.sdkman/etc/config" 2>/dev/null || miss "the native commands turned on"
  [ -x "$HOME/.sdkman/libexec/home" ] || miss "the native commands"
}

# Looks at the folders in ~/.sdkman/candidates/java, without loading SDKMAN. Does not check that each
# JDK is the newest build: --update does that.
check_java() {
  local dir="$HOME/.sdkman/candidates/java" v d found current
  for v in "${JAVA_VERSIONS[@]}"; do
    found=0
    for d in "$dir"/*; do
      [[ ${d##*/} =~ ^$v([.+][0-9.+]*)?-tem$ ]] && found=1
    done
    [ "$found" = 1 ] || miss "Temurin $v"
  done
  current="$(readlink "$dir/current" 2>/dev/null || true)"
  [[ ${current##*/} =~ ^${JAVA_VERSIONS[0]}([.+][0-9.+]*)?-tem$ ]] || miss "Temurin ${JAVA_VERSIONS[0]} as the default"
  need_file "$SETUP_DIR/env.d/java.sh"
}
