# shellcheck shell=bash
# Group "Desktop apps": desktop programs, only on Linux that is not WSL (on WSL, use the Windows apps).
# setup.sh loads this file.
# Installs:
#   vscode-insiders  VS Code Insiders (code-insiders) from the apt repository of Microsoft:
#                    /etc/apt/sources.list.d/vscode.sources and the key /usr/share/keyrings/microsoft.gpg.
#                    --update gets the new builds with apt-get upgrade. Also libssl3t64 (OpenSSL 3): vsce-sign, which
#                    checks the extension signatures, needs libssl.so.3, and Ubuntu 26.10 has only OpenSSL 4.
#   clickup          the ClickUp desktop app (desktop.clickup.com/linux), extracted to ~/.local/opt/clickup; its menu
#                    entry; the AppArmor profile /etc/apparmor.d/clickup (sudo) for its sandbox.
#   slack            the Slack desktop app (slack-desktop) from the apt repository of Slack:
#                    /etc/apt/sources.list.d/slack.sources, the key /usr/share/keyrings/slack.gpg and /etc/default/slack.
#                    --update gets the new versions with apt-get upgrade.
#   bruno            the Bruno API client from the apt repository of Bruno: /etc/apt/sources.list.d/bruno.sources and
#                    the key /usr/share/keyrings/bruno.gpg. --update gets the new versions with apt-get upgrade.
#   jetbrains        JetBrains Toolbox, extracted to ~/.local/opt/jetbrains-toolbox. Only extracted: the first start
#                    adds its menu entry and autostart. It runs from that folder and updates itself there.
#   vscode-plugins   the extensions of VSCODE_EXTENSIONS (setup.sh) in VS Code Insiders, when they are
#                    missing. --update also updates all the installed extensions.
#   ghostty          the Ghostty terminal: the AppImage of pkgforge-dev/ghostty-appimage (newest release), extracted to
#                    ~/.local/opt/ghostty; its menu entry.

# The same file names and content as the package writes, so its install script keeps them and does not ask.
step_vscode_insiders() {
  local key=/usr/share/keyrings/microsoft.gpg
  sudo apt-get install -y gpg
  curl -fsSL https://packages.microsoft.com/keys/microsoft.asc | gpg --dearmor | sudo tee "$key" >/dev/null
  printf '%s\n' 'Types: deb' 'URIs: https://packages.microsoft.com/repos/code' 'Suites: stable' 'Components: main' \
    "Architectures: $(dpkg --print-architecture)" "Signed-By: $key" | sudo tee /etc/apt/sources.list.d/vscode.sources >/dev/null
  sudo apt-get update
  sudo apt-get install -y code-insiders libssl3t64
}

check_vscode_insiders() {
  need_pkg code-insiders libssl3t64
  need_file /etc/apt/sources.list.d/vscode.sources
}

apparmor_on() { have aa-enabled && aa-enabled -q; }   # active, not only installed: a container has no AppArmor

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
  if apparmor_on; then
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

# The repository and key of the Bruno docs (docs.usebruno.com), as a .sources file. Bruno has only amd64. The package
# makes its chrome-sandbox SUID, so its sandbox needs no AppArmor profile.
step_bruno() {
  local key=/usr/share/keyrings/bruno.gpg
  sudo apt-get install -y gpg
  curl -fsSL "https://keyserver.ubuntu.com/pks/lookup?op=get&search=0x9FA6017ECABE0266" | gpg --dearmor | sudo tee "$key" >/dev/null
  printf '%s\n' 'Types: deb' 'URIs: https://debian.usebruno.com/' 'Suites: bruno' 'Components: stable' \
    'Architectures: amd64' "Signed-By: $key" | sudo tee /etc/apt/sources.list.d/bruno.sources >/dev/null
  sudo apt-get update
  sudo apt-get install -y bruno
}

check_bruno() {
  need_pkg bruno
  need_file /etc/apt/sources.list.d/bruno.sources
}

# The official download (the newest version, for this architecture). Toolbox updates itself in its folder, so
# --update does not download it again.
step_jetbrains() {
  local dir="$HOME/.local/opt/jetbrains-toolbox" platform=linux tmp
  if [ -x "$dir/bin/jetbrains-toolbox" ]; then echo "already extracted (it updates itself)"; return 0; fi
  [ "$(dpkg --print-architecture)" != arm64 ] || platform=linuxARM64
  tmp="$(mktemp -d)"
  curl -fsSL -o "$tmp/toolbox.tar.gz" "https://data.services.jetbrains.com/products/download?code=TBA&platform=$platform"
  mkdir -p "$tmp/x"
  tar -xzf "$tmp/toolbox.tar.gz" -C "$tmp/x" --strip-components=1   # the folder jetbrains-toolbox-<version>
  rm -rf "$dir"
  mkdir -p "$(dirname "$dir")"
  mv "$tmp/x" "$dir"
  rm -rf "$tmp"
  echo "start it once: $dir/bin/jetbrains-toolbox"
}

check_jetbrains() {
  [ -x "$HOME/.local/opt/jetbrains-toolbox/bin/jetbrains-toolbox" ] || miss "~/.local/opt/jetbrains-toolbox"
}

# Ghostty publishes only source code: a community AppImage (github.com/pkgforge-dev/ghostty-appimage) has the new
# releases soon, not only with a new Ubuntu. Extracted, so it needs no FUSE. --update downloads it again.
step_ghostty() {
  local dir="$HOME/.local/opt/ghostty" apps="$HOME/.local/share/applications" url tmp
  if [ ! -x "$dir/AppRun" ] || updating; then
    url="$(curl -fsSL https://api.github.com/repos/pkgforge-dev/ghostty-appimage/releases/latest \
      | grep -o "\"browser_download_url\": *\"[^\"]*-$(uname -m)\.AppImage\"" | grep -o 'https://[^"]*' || true)"
    [ -n "$url" ] || { echo "no Ghostty AppImage for $(uname -m) in the newest release"; return 1; }
    tmp="$(mktemp -d)"
    curl -fsSL -o "$tmp/ghostty.AppImage" "$url"
    chmod +x "$tmp/ghostty.AppImage"
    (cd "$tmp" && ./ghostty.AppImage --appimage-extract >/dev/null)
    rm -rf "$dir"
    mkdir -p "$(dirname "$dir")"
    mv "$(cd -P "$tmp/squashfs-root" && pwd)" "$dir"     # its runtime extracts to AppDir, squashfs-root is a link to it
    rm -rf "$tmp"
  else
    echo "already installed"
  fi
  mkdir -p "$apps"                                       # the menu entry; its TryExec looks for ghostty on PATH
  sed -e '/^TryExec=/d' -e "s#^Exec=ghostty#Exec=\"$dir/AppRun\"#" -e "s#^Icon=.*#Icon=$dir/com.mitchellh.ghostty.png#" \
    "$dir/com.mitchellh.ghostty.desktop" > "$apps/com.mitchellh.ghostty.desktop"
  if have update-desktop-database; then update-desktop-database "$apps"; fi
}

check_ghostty() {
  [ -x "$HOME/.local/opt/ghostty/AppRun" ] || miss "~/.local/opt/ghostty"
  need_file "$HOME/.local/share/applications/com.mitchellh.ghostty.desktop"
}

# The extension ids are case-insensitive: --list-extensions can print them in another case.
step_vscode_plugins() {
  local ext installed
  installed="$(code-insiders --list-extensions)"
  for ext in "${VSCODE_EXTENSIONS[@]}"; do
    if grep -qixF "$ext" <<< "$installed"; then echo "$ext: installed"; else code-insiders --install-extension "$ext"; fi
  done
  if updating; then code-insiders --update-extensions; fi
}

check_vscode_plugins() {
  local ext installed
  have code-insiders || { miss "code-insiders"; return 0; }
  installed="$(code-insiders --list-extensions 2>/dev/null)"
  for ext in "${VSCODE_EXTENSIONS[@]}"; do grep -qixF "$ext" <<< "$installed" || miss "$ext"; done
}

check_clickup() {
  [ -x "$HOME/.local/opt/clickup/desktop" ] || miss "~/.local/opt/clickup"
  need_file "$HOME/.local/share/applications/clickup.desktop"
  if apparmor_on; then need_file /etc/apparmor.d/clickup; fi
}

# ================================================================ uninstall (--uninstall)
uninstall_ghostty() {
  rm -rf "$HOME/.local/opt/ghostty"
  rm -f "$HOME/.local/share/applications/com.mitchellh.ghostty.desktop"
  if have update-desktop-database; then update-desktop-database "$HOME/.local/share/applications"; fi
}
data_ghostty() { printf '%s\n' "$HOME/.config/ghostty" "$HOME/.cache/ghostty" "$HOME/.local/share/ghostty"; }
