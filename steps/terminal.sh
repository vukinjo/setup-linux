# shellcheck shell=bash
# Group "Terminal and shell": command-line tools, the prompt and the shell settings. setup.sh loads this file.
# Installs:
#   fzf           fzf (apt, sudo): Ctrl+R searches the history, Ctrl+T picks a file
#   zoxide        zoxide (apt, sudo): "z <folder>" jumps to a folder that you visited
#   jq            jq (apt, sudo): JSON on the command line
#   ripgrep       ripgrep (apt, sudo): the rg command, fast search in files
#   ShellCheck    the shellcheck item (apt, sudo): finds bugs in shell scripts
#   hyperfine     hyperfine (apt, sudo): benchmarks commands
#   starship      the Starship prompt in ~/.local/bin; ~/.config/starship.toml with the no-nerd-font
#                 preset, only when that file does not exist
#   awscli        AWS CLI v2 (the aws command) with the official installer of AWS, in ~/.local/aws-cli,
#                 the commands in ~/.local/bin; --update installs the newest version
#   shell-config  shell/bashrc copied to ~/.config/setup-linux/bashrc, and one line in ~/.bashrc that
#                 loads it; removes the lines that older versions of this script added to ~/.bashrc

# fzf: Ctrl+R history search, Ctrl+T file picker. zoxide: "z <dir>" jumps to a visited folder.
# shell/bashrc loads fzf and zoxide, when they are installed.
step_fzf()     { sudo apt-get install -y fzf; }

step_zoxide()  { sudo apt-get install -y zoxide; }

step_jq()      { sudo apt-get install -y jq; }

step_ripgrep() { sudo apt-get install -y ripgrep; }

step_shellcheck() { sudo apt-get install -y shellcheck; }

step_hyperfine() { sudo apt-get install -y hyperfine; }

# Starship prompt, in ~/.local/bin. The installer always installs the newest release, so --update runs it
# again. shell/bashrc loads it. ~/.config/starship.toml gets the no-nerd-font preset (plain symbols, no
# Nerd Font needed), only when the file does not exist: your own prompt settings stay.
step_starship() {
  local config="$HOME/.config/starship.toml"
  if ! have starship || updating; then
    mkdir -p "$HOME/.local/bin"
    curl -fsSL https://starship.rs/install.sh | sh -s -- --yes --bin-dir "$HOME/.local/bin"
  else
    echo "already installed"
  fi
  if [ ! -f "$config" ]; then
    mkdir -p "$(dirname "$config")"
    starship preset no-nerd-font -o "$config"
    echo "wrote the no-nerd-font preset to $config"
  else
    echo "$config exists: not changed"
  fi
}

# The official installer of AWS CLI v2 (the newest version, for this architecture), without sudo. Ubuntu has
# no apt package of v2. --update runs it again: the installer replaces the old version.
step_awscli() {
  local tmp
  if have aws && ! updating; then echo "already installed"; return 0; fi
  tmp="$(mktemp -d)"
  curl -fsSL -o "$tmp/awscliv2.zip" "https://awscli.amazonaws.com/awscli-exe-linux-$(uname -m).zip"
  unzip -q "$tmp/awscliv2.zip" -d "$tmp"
  "$tmp/aws/install" -i "$HOME/.local/aws-cli" -b "$HOME/.local/bin" --update
  rm -rf "$tmp"
  aws --version
}

# Copies shell/bashrc to ~/.config/setup-linux/bashrc (a changed copy is kept as .bak), and adds the one
# line to ~/.bashrc that loads it. Removes the lines that older versions of this script added to ~/.bashrc.
step_shell_config() {
  local src="$SCRIPT_DIR/shell/bashrc" dst="$SETUP_DIR/bashrc" tmp
  mkdir -p "$SETUP_DIR"
  if [ -f "$dst" ] && ! cmp -s "$src" "$dst"; then
    cp "$dst" "$dst.bak"
    echo "backed up $dst -> $dst.bak"
  fi
  cp "$src" "$dst"
  touch "$HOME/.bashrc"
  tmp="$(mktemp)"
  awk 'NR == FNR { old[$0] = 1; next } !($0 in old) && !/^export JAVA_HOME_[0-9]+=".*\/\.sdkman\/candidates\/java\//' \
    <(printf '%s\n' "${OLD_BASHRC_LINES[@]}") "$HOME/.bashrc" > "$tmp"
  if ! cmp -s "$tmp" "$HOME/.bashrc"; then
    cat "$tmp" > "$HOME/.bashrc"                         # keeps the permissions of ~/.bashrc
    echo "removed the lines of older versions of this script from ~/.bashrc"
  fi
  rm -f "$tmp"
  add_line "$BASHRC_LINE"
}

check_fzf()     { need_pkg fzf; }
check_zoxide()  { need_pkg zoxide; }
check_jq()      { need_pkg jq; }
check_ripgrep() { need_pkg ripgrep; }
check_shellcheck() { need_pkg shellcheck; }
check_hyperfine() { need_pkg hyperfine; }

check_starship() {
  need_cmd starship
  need_file "$HOME/.config/starship.toml"
}

check_awscli() { need_cmd aws; }

check_shell_config() {
  if [ ! -f "$SETUP_DIR/bashrc" ]; then miss "~/.config/setup-linux/bashrc"
  elif ! cmp -s "$SCRIPT_DIR/shell/bashrc" "$SETUP_DIR/bashrc"; then miss "~/.config/setup-linux/bashrc is older than shell/bashrc"
  fi
  grep -qxF "$BASHRC_LINE" "$HOME/.bashrc" 2>/dev/null || miss "the line in ~/.bashrc"
}
