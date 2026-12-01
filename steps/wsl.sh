# shellcheck shell=bash
# Group "WSL integration": settings that make Linux on WSL work well with Windows. install.sh loads this file.
# Installs:
#   wsl-settings    /etc/wsl.conf (sudo): systemd=true, appendWindowsPath=false;
#                   ~/.config/setup-linux/env.d/wsl.sh: the Windows folders that you use, on PATH;
#                   ~/.local/bin/wsl-open: opens links and files with the programs of Windows
#   wsl-networking  installs nothing: prints a PowerShell command that turns on mirrored networking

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
    profile="$(cd "$windows" && ./System32/cmd.exe /c 'echo %USERPROFILE%' 2>/dev/null | tr -d '\r')" || profile=""
    if [ -n "$profile" ]; then profile="$(wslpath -u "$profile")"; fi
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
    echo "# written by install.sh (wsl-settings step) on each run: the Windows folders on PATH"
    for d in "${dirs[@]}"; do printf 'export PATH="$PATH:%s"\n' "$d"; done
  } > "$SETUP_DIR/env.d/wsl.sh"
  if [ "${#dirs[@]}" -gt 0 ]; then printf '  Windows folder on PATH: %s\n' "${dirs[@]}"; fi
  install -m 755 "$SCRIPT_DIR/shell/wsl-open" "$HOME/.local/bin/wsl-open"
}

step_wsl_networking() {
  if [ "$(wslinfo --networking-mode 2>/dev/null || true)" = mirrored ]; then echo "already mirrored"; return 0; fi
  cat <<'EOF'
WSL uses NAT networking. Mirrored networking makes ports work on localhost in both directions
(for example, a container started with "podman run -p 5432:5432" is reachable as localhost:5432).
To turn it on, run this in Windows PowerShell. It sets networkingMode=mirrored in
%UserProfile%\.wslconfig and keeps your other settings:

$f = "$env:USERPROFILE\.wslconfig"; $c = if (Test-Path $f) { [IO.File]::ReadAllText($f) } else { '' }; if ($c -match '(?m)^[ \t]*networkingMode[ \t]*=') { $c = $c -replace '(?m)^[ \t]*networkingMode[ \t]*=.*?(?=\r?$)', 'networkingMode=mirrored' } elseif ($c -match '(?m)^\[wsl2\][ \t]*(?=\r?$)') { $c = $c -replace '(?m)^\[wsl2\][ \t]*(?=\r?$)', "[wsl2]`r`nnetworkingMode=mirrored" } else { $c = ($c.TrimEnd() + "`r`n`r`n[wsl2]`r`nnetworkingMode=mirrored`r`n").TrimStart() }; [IO.File]::WriteAllText($f, $c)

Then run "wsl --shutdown" in PowerShell (it closes all WSL windows) and open WSL again.
EOF
}
