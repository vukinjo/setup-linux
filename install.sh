#!/usr/bin/env bash
# WSL dev machine bootstrap. Safe to re-run: skips anything already installed.
# Usage: bash install.sh            install what is missing
#        bash install.sh --update   also update everything that is already installed
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

have() { command -v "$1" >/dev/null 2>&1; }
is_wsl() { [ -n "${WSL_DISTRO_NAME:-}" ] || grep -qi microsoft /proc/version 2>/dev/null; }
step() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }

UPDATE=0
case "${1:-}" in
  "") ;;
  --update) UPDATE=1 ;;
  -h|--help) echo "usage: bash install.sh [--update]"; exit 0 ;;
  *) echo "usage: bash install.sh [--update]" >&2; exit 1 ;;
esac
updating() { [ "$UPDATE" = 1 ]; }

if [ "$(id -u)" -eq 0 ]; then
  echo "Run this as your normal user (bash install.sh), not with sudo." >&2
  exit 1
fi

# ---------------------------------------------------------------- log
LOG_FILE="$HOME/setup-$(date +%Y%m%d-%H%M%S).log"
exec > >(tee -a "$LOG_FILE") 2>&1                       # everything below also goes to the log
echo "logging to $LOG_FILE"

# ---------------------------------------------------------------- apt
step "apt packages"
sudo apt-get update
sudo apt-get install -y \
  build-essential \
  curl git zip unzip ca-certificates \
  ripgrep

# podman (no Docker)
step "podman"
sudo apt-get install -y podman podman-compose      # podman-compose makes `podman compose` work
# short image names (postgres:16) resolve to docker.io (docker.io/library/postgres:16)
mkdir -p "$HOME/.config/containers/registries.conf.d"
echo 'unqualified-search-registries = ["docker.io"]' > "$HOME/.config/containers/registries.conf.d/00-shortnames.conf"

# terminal tools: fzf (Ctrl+R history search, Ctrl+T file picker), zoxide (z <dir> jumps to visited dirs), jq (JSON)
step "terminal tools"
sudo apt-get install -y fzf zoxide jq

# VS Code stable (native Linux only; on WSL use the Windows install instead)
if ! is_wsl && ! have code; then
  step "vscode (stable)"
  case "$(dpkg --print-architecture)" in
    amd64) vsc_arch=x64 ;;
    arm64) vsc_arch=arm64 ;;
    *)     vsc_arch="" ;;
  esac
  if [ -n "$vsc_arch" ]; then
    tmp_deb="$(mktemp -d)/code.deb"
    curl -fsSL -o "$tmp_deb" "https://code.visualstudio.com/sha/download?build=stable&os=linux-deb-$vsc_arch"
    # let the package add Microsoft's apt repo so 'apt upgrade' keeps it updated
    echo "code code/add-microsoft-repo boolean true" | sudo debconf-set-selections
    sudo apt-get install -y "$tmp_deb"
    rm -rf "$(dirname "$tmp_deb")"
  else
    echo "skipping vscode: unsupported architecture $(dpkg --print-architecture)"
  fi
fi
if updating; then
  step "apt upgrade"
  sudo apt-get upgrade -y                               # also updates podman and VS Code (Linux)
fi
sudo -k                                                 # drop sudo; everything below runs as you

# ---------------------------------------------------------------- git defaults
step "git defaults"
git_default() { git config --global --get "$1" >/dev/null || git config --global "$1" "$2"; }   # keeps values you already set
git_default init.defaultBranch main
git_default push.autoSetupRemote true
git_default pull.rebase false
git_default core.autocrlf input                          # no Windows line endings in commits

# ---------------------------------------------------------------- node (fnm)
step "fnm + node (latest LTS)"
if ! have fnm && [ ! -x "$HOME/.local/share/fnm/fnm" ]; then
  curl -fsSL https://fnm.vercel.app/install | bash      # also adds itself to ~/.bashrc
elif updating; then
  curl -fsSL https://fnm.vercel.app/install | bash -s -- --skip-shell   # replaces fnm, leaves ~/.bashrc alone
fi
export PATH="$HOME/.local/share/fnm:$PATH"
eval "$(fnm env --shell bash)"
fnm install --lts
fnm default lts-latest
if updating; then                                        # remove Node versions other than the default
  node_default="$(fnm list | awk '/default/ {print $2; exit}')"
  if [ -n "$node_default" ]; then                        # no default found: remove nothing
    for v in $(fnm list | grep -oE 'v[0-9]+\.[0-9]+\.[0-9]+' | sort -u); do
      [ "$v" = "$node_default" ] || fnm uninstall "$v"
    done
  fi
fi

# ---------------------------------------------------------------- bun
step "bun"
if ! have bun && [ ! -x "$HOME/.bun/bin/bun" ]; then
  curl -fsSL https://bun.sh/install | bash               # adds BUN_INSTALL to ~/.bashrc
fi
export PATH="$HOME/.bun/bin:$PATH"
if updating; then bun upgrade; fi

# ---------------------------------------------------------------- python (uv)
step "uv"
if ! have uv && [ ! -x "$HOME/.local/bin/uv" ]; then
  curl -LsSf https://astral.sh/uv/install.sh | sh
fi
export PATH="$HOME/.local/bin:$PATH"
if updating; then uv self update; fi

# ---------------------------------------------------------------- rust
step "rust"
if ! have rustup && [ ! -x "$HOME/.cargo/bin/rustup" ]; then
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
fi
. "$HOME/.cargo/env"
if updating; then rustup update; fi                     # rustup itself and the installed toolchains
rustup toolchain install stable
rustup default stable
rustup component add rust-analyzer                       # used by the rust-analyzer-lsp claude plugin

# ---------------------------------------------------------------- sdkman
step "sdkman"
if [ ! -d "$HOME/.sdkman" ]; then
  curl -fsSL "https://get.sdkman.io" | bash              # adds its init lines to ~/.bashrc
fi

step "java 26 (Temurin via sdkman)"
JAVA_VERSIONS=(26)                                       # first one becomes the default
set +u                                                   # sdkman scripts use unset variables
export sdkman_auto_answer=true
. "$HOME/.sdkman/bin/sdkman-init.sh"
if updating; then sdk selfupdate; sdk update; fi        # sdkman itself and its list of versions
latest_tem() { { sdk list java | grep -oE "[[:space:]]$1\.[0-9.+]+-tem\b" | sed -n 1p | tr -d '[:space:]'; } || true; }
java_default=""
for v in "${JAVA_VERSIONS[@]}"; do
  id="$(latest_tem "$v")"
  [ -n "$id" ] || { echo "no Temurin build found for Java $v" >&2; exit 1; }
  [ -n "$java_default" ] || java_default="$id"
  if [ ! -d "$HOME/.sdkman/candidates/java/$id" ]; then
    sdk install java "$id" || { echo "java $id install failed" >&2; exit 1; }
  fi
done
sdk default java "$java_default"
set -u

# ---------------------------------------------------------------- secrets
SECRETS_FILE="$HOME/.config/secrets.env"
step "$SECRETS_FILE"
if [ ! -f "$SECRETS_FILE" ]; then                        # never overwrite tokens you already filled in
  mkdir -p "$(dirname "$SECRETS_FILE")"
  cat > "$SECRETS_FILE" <<'EOF'
# Tokens for the Claude Code service agents. ~/.bashrc loads this file. Keep it private (mode 600).
# To set a token, remove the leading "# " of its line and fill in the value.
# export GITHUB_TOKEN="github_pat_..."    # fine-grained, read-only
# export GITLAB_TOKEN="glpat-..."         # read_api scope only
# export GITLAB_URL="https://gitlab.com"  # only if your GitLab is not gitlab.com
# export CLICKUP_TOKEN="pk_..."
# export CLICKUP_TEAM_ID="..."            # only for custom task ids such as ABC-123
EOF
fi
chmod 600 "$SECRETS_FILE"
grep -qxF '[ -f ~/.config/secrets.env ] && . ~/.config/secrets.env' ~/.bashrc || \
  echo '[ -f ~/.config/secrets.env ] && . ~/.config/secrets.env' >> ~/.bashrc
. "$SECRETS_FILE"

# ---------------------------------------------------------------- claude code
step "claude code"
have claude || curl -fsSL https://claude.ai/install.sh | bash
if updating; then claude update; fi

# copy everything in ./claude (next to this script) into ~/.claude
# {{CLAUDE_HOME}} in a file becomes the absolute path of ~/.claude (the github agent's hook needs it)
# an existing file with different content is kept as <file>.bak
if [ -d "$SCRIPT_DIR/claude" ]; then
  step "claude config -> ~/.claude"
  rendered="$(mktemp)"
  while IFS= read -r -d '' src; do
    dst="$HOME/.claude/${src#"$SCRIPT_DIR/claude/"}"
    mkdir -p "$(dirname "$dst")"
    sed "s#{{CLAUDE_HOME}}#$HOME/.claude#g" "$src" > "$rendered"
    if [ -f "$dst" ] && ! cmp -s "$rendered" "$dst"; then
      cp "$dst" "$dst.bak"
      echo "backed up $dst -> $dst.bak"
    fi
    cp "$rendered" "$dst"
    chmod --reference="$src" "$dst"
  done < <(find "$SCRIPT_DIR/claude" -type f -print0)
  rm -f "$rendered"

  step "agent hooks: self-check"
  bash "$HOME/.claude/hooks/test-bun-script-only.sh"
  bash "$HOME/.claude/hooks/test-read-only-bash.sh"
  [ -n "${GITHUB_TOKEN:-}" ] || echo "note: GITHUB_TOKEN is not set; add a read-only fine-grained token to $SECRETS_FILE for the github agent"
  [ -n "${GITLAB_TOKEN:-}" ] || echo "note: GITLAB_TOKEN is not set; add a read_api token to $SECRETS_FILE for the gitlab agent (and GITLAB_URL if it is not gitlab.com)"
  [ -n "${CLICKUP_TOKEN:-}" ] || echo "note: CLICKUP_TOKEN is not set; add it to $SECRETS_FILE for the clickup agent (optional: CLICKUP_TEAM_ID, only for custom task ids such as ABC-123)"
else
  echo "no claude/ folder next to the script, skipping claude config"
fi

step "claude plugins"
claude plugin install ponytail --marketplace DietrichGebert/ponytail --yes   # no-op if installed
claude plugin install rust-analyzer-lsp@anthropic-plugin-directory --yes
claude plugin install egm --marketplace google/elephant-goldfish-model --yes
if updating; then
  claude plugin marketplace update                       # refresh all plugin catalogs
  for p in ponytail@ponytail rust-analyzer-lsp@anthropic-plugin-directory egm@egm; do
    claude plugin update "$p"                            # takes effect after a Claude Code restart
  done
fi

# ---------------------------------------------------------------- directories
step "~/projects"
mkdir -p "$HOME/projects"                               # no-op if it exists

# ---------------------------------------------------------------- shell config
step "~/.bashrc"
grep -qxF 'export PATH="$HOME/.local/bin:$PATH"' ~/.bashrc || \
  echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc

if is_wsl; then                                         # VS Code Insiders from Windows
  grep -qxF "alias code='code-insiders'" ~/.bashrc || \
    echo "alias code='code-insiders'" >> ~/.bashrc
fi

grep -qxF 'export JAVA_HOME="$HOME/.sdkman/candidates/java/current"' ~/.bashrc || \
  echo 'export JAVA_HOME="$HOME/.sdkman/candidates/java/current"' >> ~/.bashrc

grep -qxF 'eval "$(fzf --bash)"' ~/.bashrc || echo 'eval "$(fzf --bash)"' >> ~/.bashrc
grep -qxF 'eval "$(zoxide init bash)"' ~/.bashrc || echo 'eval "$(zoxide init bash)"' >> ~/.bashrc

# ---------------------------------------------------------------- wsl networking
if is_wsl && [ "$(wslinfo --networking-mode 2>/dev/null || true)" != "mirrored" ]; then
  step "WSL networking: manual step in Windows"
  cat <<'EOF'
WSL uses NAT networking. Mirrored networking makes ports work on localhost in both directions
(for example, a container started with "podman run -p 5432:5432" is reachable as localhost:5432).
To turn it on, run this in Windows PowerShell. It sets networkingMode=mirrored in
%UserProfile%\.wslconfig and keeps your other settings:

$f = "$env:USERPROFILE\.wslconfig"; $c = if (Test-Path $f) { [IO.File]::ReadAllText($f) } else { '' }; if ($c -match '(?m)^[ \t]*networkingMode[ \t]*=') { $c = $c -replace '(?m)^[ \t]*networkingMode[ \t]*=.*?(?=\r?$)', 'networkingMode=mirrored' } elseif ($c -match '(?m)^\[wsl2\][ \t]*(?=\r?$)') { $c = $c -replace '(?m)^\[wsl2\][ \t]*(?=\r?$)', "[wsl2]`r`nnetworkingMode=mirrored" } else { $c = ($c.TrimEnd() + "`r`n`r`n[wsl2]`r`nnetworkingMode=mirrored`r`n").TrimStart() }; [IO.File]::WriteAllText($f, $c)

Then run "wsl --shutdown" in PowerShell (it closes all WSL windows) and open WSL again.
EOF
fi

step "done. Open a new shell (or run: source ~/.bashrc). Log: $LOG_FILE"
node -v; bun -v; uv --version; rustc --version; java -version
