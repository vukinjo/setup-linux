# shellcheck shell=bash
# Group "Build basics": the apt packages that the other items need. setup.sh loads this file.
# Installs (apt, with sudo):
#   apt          build-essential (gcc, make, ...), curl, git, zip, unzip, ca-certificates
#   apt-upgrade  with --update only, not in the menu: apt-get upgrade of all apt packages

step_apt() {
  sudo apt-get update
  sudo apt-get install -y build-essential curl git zip unzip ca-certificates
}

step_apt_upgrade() {
  sudo apt-get upgrade -y                                # also podman, fzf, zoxide, jq, ripgrep, shellcheck, hyperfine, php, code-insiders, slack-desktop, bruno and sox (WSL)
}

check_apt() { need_pkg build-essential curl git zip unzip ca-certificates; }
