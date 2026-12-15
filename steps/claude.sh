# shellcheck shell=bash
# Group "Claude Code": the CLI, the global configuration and the plugins. setup.sh loads this file.
# Installs (as you, no sudo):
#   secrets         ~/.config/secrets.env (mode 600) for the agent tokens; never changed once it exists
#   claude          Claude Code in ~/.local/bin
#   claude-config   everything in claude/ copied to ~/.claude: CLAUDE.md, rules, agents, the API clients
#                   of the agents, hooks, settings.json (a changed file is kept as <file>.bak)
#   agent-hooks     installs nothing: runs the self-checks of the agent hooks, notes missing tokens
#   claude-plugins  the plugins ponytail, rust-analyzer-lsp and egm
#   ticket-flow     the ticket flow (ticket-flow/README.md): the tf- slash commands in ~/.claude/commands,
#                   rules.md, the templates and the README in ~/.claude/ticket-flow (replaced, no .bak);
#                   moves the work folder of an older version from ~/ticket-flow to ~/projects/ticket-flow-tickets

step_secrets() {
  if [ ! -f "$SECRETS_FILE" ]; then                      # never overwrite tokens you already filled in
    mkdir -p "$(dirname "$SECRETS_FILE")"
    cat > "$SECRETS_FILE" <<'EOF'
# Tokens and API addresses for the Claude Code service agents. ~/.bashrc loads this file. Keep it private (mode 600).
# To set a value, remove the leading "# " of its line and fill in the value. An address is needed only when it is not the default shown.
# export GITHUB_TOKEN="github_pat_..."                      # fine-grained, read-only
# export GITHUB_API_URL="https://api.github.com"            # the public GitHub
# export GITLAB_TOKEN="glpat-..."                           # read_api scope only
# export GITLAB_URL="https://gitlab.com"                    # the address of your GitLab instance
# export CLICKUP_TOKEN="pk_..."
# export CLICKUP_API_URL="https://api.clickup.com/api/v2"
EOF
  fi
  chmod 600 "$SECRETS_FILE"                              # shell/bashrc loads it
}

step_claude() {
  if ! have claude; then
    curl -fsSL https://claude.ai/install.sh | bash
  elif updating; then
    claude update
  fi
}

# copy_rendered <src> <dst> [no-backup]: copies one file. {{CLAUDE_HOME}} in it becomes the absolute path of
# ~/.claude (the agent hooks and the ticket flow need it). A changed file is kept as <dst>.bak, unless no-backup.
copy_rendered() {
  local src=$1 dst=$2 backup=${3:-} rendered
  mkdir -p "$(dirname "$dst")"
  rendered="$(mktemp)"
  sed "s#{{CLAUDE_HOME}}#$HOME/.claude#g" "$src" > "$rendered"
  if [ "$backup" != no-backup ] && [ -f "$dst" ] && ! cmp -s "$rendered" "$dst"; then
    cp "$dst" "$dst.bak"
    echo "backed up $dst -> $dst.bak"
  fi
  cp "$rendered" "$dst"
  chmod --reference="$src" "$dst"
  rm -f "$rendered"
}

# Copies everything in ./claude (next to this script) into ~/.claude.
step_claude_config() {
  if [ ! -d "$SCRIPT_DIR/claude" ]; then echo "no claude/ folder next to the script: nothing to copy"; return 0; fi
  local src
  while IFS= read -r -d '' src; do
    copy_rendered "$src" "$HOME/.claude/${src#"$SCRIPT_DIR/claude/"}"
  done < <(find "$SCRIPT_DIR/claude" -type f -print0)
}

# Copies ./ticket-flow: the tf- commands to ~/.claude/commands, the other files to ~/.claude/ticket-flow.
# A changed file is replaced without a .bak. A tf- command in ~/.claude/commands that ticket-flow/commands no
# longer has (an old command) is removed. The old work folder ~/ticket-flow moves, as a whole, to
# ~/projects/ticket-flow-tickets; when that folder already exists, the step fails and moves nothing.
step_ticket_flow() {
  local src dst
  for src in "$SCRIPT_DIR"/ticket-flow/*; do
    if [ -f "$src" ]; then copy_rendered "$src" "$HOME/.claude/ticket-flow/$(basename "$src")" no-backup; fi
  done
  for src in "$SCRIPT_DIR"/ticket-flow/commands/tf-*.md; do
    copy_rendered "$src" "$HOME/.claude/commands/$(basename "$src")" no-backup
  done
  for dst in "$HOME"/.claude/commands/tf-*.md; do
    if [ -f "$dst" ] && [ ! -f "$SCRIPT_DIR/ticket-flow/commands/$(basename "$dst")" ]; then
      rm "$dst"
      echo "removed the old command $dst"
    fi
  done
  if [ -d "$HOME/ticket-flow" ]; then bash "$SCRIPT_DIR/ticket-flow/migrate-ticket-folders.sh"; fi
}

step_agent_hooks() {
  local t
  for t in test-bun-script-only.sh test-read-only-bash.sh; do
    if [ -f "$HOME/.claude/hooks/$t" ]; then bash "$HOME/.claude/hooks/$t"; else echo "$t not installed"; fi
  done
  if [ -f "$SECRETS_FILE" ]; then . "$SECRETS_FILE"; fi
  [ -n "${GITHUB_TOKEN:-}" ] || warn "note: GITHUB_TOKEN is not set; add a read-only fine-grained token to $SECRETS_FILE for the github agent"
  [ -n "${GITLAB_TOKEN:-}" ] || warn "note: GITLAB_TOKEN is not set; add a read_api token to $SECRETS_FILE for the gitlab agent (and GITLAB_URL if it is not gitlab.com)"
  [ -n "${CLICKUP_TOKEN:-}" ] || warn "note: CLICKUP_TOKEN is not set; add it to $SECRETS_FILE for the clickup agent"
}

step_claude_plugins() {
  claude plugin install ponytail --marketplace DietrichGebert/ponytail --yes   # no-op if installed
  claude plugin install rust-analyzer-lsp@anthropic-plugin-directory --yes
  claude plugin install egm --marketplace google/elephant-goldfish-model --yes
  if updating; then
    claude plugin marketplace update                     # refresh all plugin catalogs
    local p
    for p in ponytail@ponytail rust-analyzer-lsp@anthropic-plugin-directory egm@egm; do
      claude plugin update "$p"                          # takes effect after a Claude Code restart
    done
  fi
}

check_secrets() {
  if [ ! -f "$SECRETS_FILE" ]; then miss "${SECRETS_FILE/#"$HOME"/\~}"
  elif [ "$(stat -c %a "$SECRETS_FILE")" != 600 ]; then miss "mode 600 of ${SECRETS_FILE/#"$HOME"/\~}"
  fi
}

check_claude() { need_cmd claude; }

# need_copies <folder> <dst folder>: a missing part for each file of the folder that is not in the dst folder
need_copies() {
  local src n=0
  while IFS= read -r -d '' src; do
    [ -f "$2/${src#"$1/"}" ] || n=$(( n + 1 ))
  done < <(find "$1" -type f -print0)
  [ "$n" = 0 ] || miss "$n file(s) in ${2/#"$HOME"/\~}"
}

check_claude_config() { need_copies "$SCRIPT_DIR/claude" "$HOME/.claude"; }

check_ticket_flow() {
  local src n=0
  for src in "$SCRIPT_DIR"/ticket-flow/*; do
    [ ! -f "$src" ] || [ -f "$HOME/.claude/ticket-flow/${src##*/}" ] || n=$(( n + 1 ))
  done
  for src in "$SCRIPT_DIR"/ticket-flow/commands/tf-*.md; do
    [ -f "$HOME/.claude/commands/${src##*/}" ] || n=$(( n + 1 ))
  done
  [ "$n" = 0 ] || miss "$n file(s) in ~/.claude"
}

# The step installs nothing: the check lists the hook self-checks that are not installed, and notes the
# tokens that are not set. It does not run the self-checks.
check_agent_hooks() {
  local t unset
  for t in test-bun-script-only.sh test-read-only-bash.sh; do need_file "$HOME/.claude/hooks/$t"; done
  unset="$( (if [ -f "$SECRETS_FILE" ]; then . "$SECRETS_FILE" >/dev/null 2>&1; fi
             for t in GITHUB_TOKEN GITLAB_TOKEN CLICKUP_TOKEN; do [ -n "${!t:-}" ] || printf "%s " "$t"; done) )"
  [ -z "$unset" ] || NOTE="tokens not set: ${unset% }"
}

check_claude_plugins() {
  local p list
  have claude || { miss "claude"; return 0; }
  list="$(claude plugin list 2>/dev/null || true)"
  for p in ponytail@ponytail rust-analyzer-lsp@anthropic-plugin-directory egm@egm; do
    [[ $list == *"$p"* ]] || miss "${p%%@*}"
  done
}
