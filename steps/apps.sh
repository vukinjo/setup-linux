# shellcheck shell=bash
# Group "Desktop apps": desktop programs, only on Linux that is not WSL (on WSL, use the Windows apps).
# setup.sh loads this file.
# Installs:
#   vscode-insiders  VS Code Insiders (code-insiders) from the apt repository of Microsoft:
#                    /etc/apt/sources.list.d/vscode.sources and the key /usr/share/keyrings/microsoft.gpg.
#                    --update gets the new builds with apt-get upgrade.
#   clickup          the ClickUp desktop app (desktop.clickup.com/linux), extracted to ~/.local/opt/clickup; its menu
#                    entry; the AppArmor profile /etc/apparmor.d/clickup (sudo) for its sandbox.
#   slack            the Slack desktop app (slack-desktop) from the apt repository of Slack:
#                    /etc/apt/sources.list.d/slack.sources, the key /usr/share/keyrings/slack.gpg and /etc/default/slack.
#                    --update gets the new versions with apt-get upgrade.

# The same file names and content as the package writes, so its install script keeps them and does not ask.
step_vscode_insiders() {
  local key=/usr/share/keyrings/microsoft.gpg
  sudo apt-get install -y gpg
  curl -fsSL https://packages.microsoft.com/keys/microsoft.asc | gpg --dearmor | sudo tee "$key" >/dev/null
  printf '%s\n' 'Types: deb' 'URIs: https://packages.microsoft.com/repos/code' 'Suites: stable' 'Components: main' \
    "Architectures: $(dpkg --print-architecture)" "Signed-By: $key" | sudo tee /etc/apt/sources.list.d/vscode.sources >/dev/null
  sudo apt-get update
  sudo apt-get install -y code-insiders
}

check_vscode_insiders() {
  need_pkg code-insiders
  need_file /etc/apt/sources.list.d/vscode.sources
}

# ClickUp has no apt repository: its official AppImage, extracted, so it needs no FUSE. An AppArmor profile lets
# the Chromium sandbox of the app use user namespaces: Ubuntu 24.04 and later block them for a program without one.
# --update downloads it again: the extracted app cannot update itself.
step_clickup() {
  local dir="$HOME/.local/opt/clickup" apps="$HOME/.local/share/applications" tmp
  if [ ! -x "$dir/desktop" ] || updating; then
    tmp="$(mktemp -d)"
    curl -fsSL -o "$tmp/clickup.AppImage" https://desktop.clickup.com/linux
    chmod +x "$tmp/clickup.AppImage"
    (cd "$tmp" && ./clickup.AppImage --appimage-extract >/dev/null)
    rm -rf "$dir"
    mkdir -p "$(dirname "$dir")"
    mv "$tmp/squashfs-root" "$dir"
    rm -rf "$tmp"
  else
    echo "already installed"
  fi
  mkdir -p "$apps"                                       # the menu entry; "desktop" is the program in the AppImage
  sed -e "s#^Exec=.*#Exec=\"$dir/desktop\" %U#" -e "s#^Icon=.*#Icon=$dir/desktop.png#" "$dir/desktop.desktop" > "$apps/clickup.desktop"
  if have update-desktop-database; then update-desktop-database "$apps"; fi   # the clickup:// links
  if have apparmor_parser; then
    printf '%s\n' 'abi <abi/4.0>,' 'include <tunables/global>' '' "profile clickup \"$dir/desktop\" flags=(unconfined) {" \
      '  userns,' '  include if exists <local/clickup>' '}' | sudo tee /etc/apparmor.d/clickup >/dev/null
    sudo apparmor_parser -r /etc/apparmor.d/clickup
  else
    echo "no AppArmor (the test container?): no profile"
  fi
}

# The package has a daily cron job that adds slack.list and keys in trusted.gpg.d. /etc/default/slack stops it:
# then it only fixes slack.list, and there is none. Ubuntu's AppArmor has a profile for the app (/usr/lib/slack/slack).
step_slack() {
  local key=/usr/share/keyrings/slack.gpg
  sudo apt-get install -y gpg
  curl -fsSL https://packagecloud.io/slacktechnologies/slack/gpgkey | gpg --dearmor | sudo tee "$key" >/dev/null
  printf '%s\n' 'Types: deb' 'URIs: https://packagecloud.io/slacktechnologies/slack/debian/' 'Suites: jessie' 'Components: main' \
    'Architectures: amd64' "Signed-By: $key" | sudo tee /etc/apt/sources.list.d/slack.sources >/dev/null   # Slack has only amd64
  printf '%s\n' 'repo_add_once="false"' 'repo_reenable_on_distupgrade="false"' | sudo tee /etc/default/slack >/dev/null
  sudo apt-get update
  sudo apt-get install -y slack-desktop
}

check_slack() {
  need_pkg slack-desktop
  need_file /etc/apt/sources.list.d/slack.sources
}

check_clickup() {
  [ -x "$HOME/.local/opt/clickup/desktop" ] || miss "~/.local/opt/clickup"
  need_file "$HOME/.local/share/applications/clickup.desktop"
  if have apparmor_parser; then need_file /etc/apparmor.d/clickup; fi
}
