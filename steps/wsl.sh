# shellcheck shell=bash
# Group "WSL integration": settings that make Linux on WSL work well with Windows. setup.sh loads this file.
# Installs:
#   wsl-settings    /etc/wsl.conf (sudo): systemd=true, appendWindowsPath=false;
#                   ~/.config/setup-linux/env.d/wsl.sh: the Windows folders that you use, on PATH;
#                   ~/.local/bin/wsl-open: opens links and files with the programs of Windows
#   claude-voice    sox and libsox-fmt-pulse (apt, sudo): /voice in Claude Code records with them
#   wsl-networking  installs nothing: prints a PowerShell command that turns on mirrored networking
#   ssh-keys        ~/.ssh: copies of the SSH key pairs and known_hosts of %USERPROFILE%\.ssh in Windows

# win_profile: prints the Linux path of %USERPROFILE% (for example /mnt/c/Users/you), or nothing
# without wslpath (the test container) or when cmd.exe does not answer
win_profile() {
  local windows profile
  have wslpath || return 0
  windows="$(wslpath -u 'C:\Windows')"
  profile="$(cd "$windows" && ./System32/cmd.exe /c 'echo %USERPROFILE%' 2>/dev/null | tr -d '\r')" || profile=""
  if [ -n "$profile" ]; then wslpath -u "$profile"; fi
}

# /etc/wsl.conf: systemd on (for the Podman socket), and no Windows PATH in Linux: WSL adds
# all Windows PATH folders, which makes command lookup and tab completion slow. env.d/wsl.sh adds back
# the Windows folders that you use: System32, Windows, PowerShell and VS Code Insiders. wsl-open
# opens links in the browser of Windows. /etc/wsl.conf takes effect after a restart of WSL.
step_wsl_settings() {
  local conf=/etc/wsl.conf current new windows profile="" d dirs=()
  current="$(if [ -f "$conf" ]; then cat "$conf"; fi)"
  new="$(printf '%s' "$current" | ini_set boot systemd true | ini_set interop appendWindowsPath false)"
  if [ "$new" != "$current" ]; then
    printf '%s\n' "$new" | sudo tee "$conf" >/dev/null
    warn "note: /etc/wsl.conf changed. To use it, run \"wsl --shutdown\" in PowerShell (it closes all WSL windows) and open WSL again."
  else
    echo "/etc/wsl.conf: already set"
  fi
  if have wslpath; then
    windows="$(wslpath -u 'C:\Windows')"
    profile="$(win_profile)"
    for d in "$windows/System32" "$windows" "$windows/System32/WindowsPowerShell/v1.0" \
             "$profile/AppData/Local/Programs/Microsoft VS Code Insiders/bin" \
             "$(wslpath -u 'C:\Program Files')/Microsoft VS Code Insiders/bin"; do
      if [ -d "$d" ]; then dirs+=("$d"); fi
    done
  else
    echo "no wslpath (the test container?): no Windows folders on PATH"
  fi
  mkdir -p "$SETUP_DIR/env.d" "$HOME/.local/bin"
  {
    echo "# written by setup.sh (wsl-settings step) on each run: the Windows folders on PATH"
    for d in "${dirs[@]}"; do printf 'export PATH="$PATH:%s"\n' "$d"; done
  } > "$SETUP_DIR/env.d/wsl.sh"
  if [ "${#dirs[@]}" -gt 0 ]; then printf '  Windows folder on PATH: %s\n' "${dirs[@]}"; fi
  install -m 755 "$SCRIPT_DIR/shell/wsl-open" "$HOME/.local/bin/wsl-open"
}

# /voice (voice dictation in Claude Code) records with SoX on WSL: through the PulseAudio of WSLg, because ALSA
# cannot record there. On native Linux, Claude Code records without SoX.
step_claude_voice() { sudo apt-get install -y sox libsox-fmt-pulse; }

step_wsl_networking() {
  if [ "$(wslinfo --networking-mode 2>/dev/null || true)" = mirrored ]; then echo "already mirrored"; return 0; fi
  cat >&3 <<'EOF'
WSL uses NAT networking. Mirrored networking makes ports work on localhost in both directions
(for example, a container started with "podman run -p 5432:5432" is reachable as localhost:5432).
To turn it on, run this in Windows PowerShell. It sets networkingMode=mirrored in
%UserProfile%\.wslconfig and keeps your other settings:

$f = "$env:USERPROFILE\.wslconfig"; $c = if (Test-Path $f) { [IO.File]::ReadAllText($f) } else { '' }; if ($c -match '(?m)^[ \t]*networkingMode[ \t]*=') { $c = $c -replace '(?m)^[ \t]*networkingMode[ \t]*=.*?(?=\r?$)', 'networkingMode=mirrored' } elseif ($c -match '(?m)^\[wsl2\][ \t]*(?=\r?$)') { $c = $c -replace '(?m)^\[wsl2\][ \t]*(?=\r?$)', "[wsl2]`r`nnetworkingMode=mirrored" } else { $c = ($c.TrimEnd() + "`r`n`r`n[wsl2]`r`nnetworkingMode=mirrored`r`n").TrimStart() }; [IO.File]::WriteAllText($f, $c)

Then run "wsl --shutdown" in PowerShell (it closes all WSL windows) and open WSL again.
EOF
}

# Copies the SSH keys of Windows to Linux, so git and ssh in WSL use the same keys. A key pair is a
# file whose first line is "-----BEGIN ... PRIVATE KEY-----" (any name, not only id_*), and its .pub
# file. Also known_hosts, when ~/.ssh has none. Never overwrites: a file that is already in ~/.ssh
# stays, with a note when it differs. Not config: it often has Windows paths (IdentityFile C:\...).
# The files on /mnt/c have no Linux permissions, and ssh refuses a private key that others can read:
# the copies get mode 600 (the private keys) and 644, ~/.ssh gets 700.
ssh_copy() {                                             # $1: the file in Windows, $2: its mode in ~/.ssh
  local dst="$HOME/.ssh/${1##*/}"
  if [ ! -e "$dst" ]; then
    install -m "$2" "$1" "$dst"
    echo "  copied ${1##*/}"
  elif cmp -s "$1" "$dst"; then
    echo "  ${1##*/}: already there"
  else
    warn "  ${1##*/}: ~/.ssh has a different file with this name; kept it, did not copy the one of Windows"
  fi
}

step_ssh_keys() {
  local profile win f n=0
  profile="$(win_profile)"
  if [ -z "$profile" ]; then echo "no Windows user folder (no wslpath, the test container?): nothing to copy"; return 0; fi
  win="$profile/.ssh"
  if [ ! -d "$win" ]; then echo "no SSH folder in Windows ($win): nothing to copy"; return 0; fi
  mkdir -p "$HOME/.ssh"
  chmod 700 "$HOME/.ssh"
  for f in "$win"/*; do
    [ -f "$f" ] && head -n 1 "$f" 2>/dev/null | grep -q -- '-----BEGIN .*PRIVATE KEY-----' || continue
    ssh_copy "$f" 600
    if [ -f "$f.pub" ]; then ssh_copy "$f.pub" 644; fi
    n=$(( n + 1 ))
  done
  if [ -f "$win/known_hosts" ]; then ssh_copy "$win/known_hosts" 644; fi
  if [ "$n" = 0 ]; then echo "no private keys in $win"; fi
}

check_wsl_settings() {
  grep -qx 'systemd=true' /etc/wsl.conf 2>/dev/null || miss "systemd=true in /etc/wsl.conf"
  grep -qx 'appendWindowsPath=false' /etc/wsl.conf 2>/dev/null || miss "appendWindowsPath=false in /etc/wsl.conf"
  need_file "$SETUP_DIR/env.d/wsl.sh"
  [ -x "$HOME/.local/bin/wsl-open" ] || miss "~/.local/bin/wsl-open"
}

check_claude_voice() { need_pkg sox libsox-fmt-pulse; }

check_wsl_networking() {
  if ! have wslinfo; then NOTE="no wslinfo (the test container?): did not check"
  elif [ "$(wslinfo --networking-mode 2>/dev/null || true)" != mirrored ]; then miss "mirrored networking"
  fi
}

check_ssh_keys() {                                       # each key pair of Windows (and known_hosts) is in ~/.ssh
  local profile f
  profile="$(win_profile)"
  if [ -z "$profile" ]; then NOTE="no Windows user folder (no wslpath, the test container?): did not check"; return 0; fi
  if [ ! -d "$profile/.ssh" ]; then NOTE="no SSH folder in Windows"; return 0; fi
  for f in "$profile/.ssh"/*; do
    [ -f "$f" ] && head -n 1 "$f" 2>/dev/null | grep -q -- '-----BEGIN .*PRIVATE KEY-----' || continue
    [ -e "$HOME/.ssh/${f##*/}" ] || miss "~/.ssh/${f##*/}"
    [ ! -f "$f.pub" ] || [ -e "$HOME/.ssh/${f##*/}.pub" ] || miss "~/.ssh/${f##*/}.pub"
  done
  [ ! -f "$profile/.ssh/known_hosts" ] || [ -e "$HOME/.ssh/known_hosts" ] || miss "~/.ssh/known_hosts"
}
