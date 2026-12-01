# shellcheck shell=bash
# Group "Claude Code": the CLI, the global configuration and the plugins. install.sh loads this file.
# Installs (as you, no sudo):
#   secrets         ~/.config/secrets.env (mode 600) for the agent tokens; never changed once it exists
#   claude          Claude Code in ~/.local/bin
#   claude-config   everything in claude/ copied to ~/.claude: CLAUDE.md, rules, agents, the API clients
#                   of the agents, hooks, settings.json (a changed file is kept as <file>.bak)
#   agent-hooks     installs nothing: runs the self-checks of the agent hooks, notes missing tokens
#   claude-plugins  the plugins ponytail, rust-analyzer-lsp and egm
#   ticket-flow     the ticket flow (ticket-flow/README.md): the tf- slash commands in ~/.claude/commands,
#                   rules.md, the templates and the README in ~/.claude/ticket-flow (a changed file is kept
#                   as <file>.bak)

step_secrets() {
  if [ ! -f "$SECRETS_FILE" ]; then                      # never overwrite tokens you already filled in
    mkdir -p "$(dirname "$SECRETS_FILE")"
    cat > "$SECRETS_FILE" <<'EOF'
# Tokens for the Claude Code service agents. ~/.bashrc loads this file. Keep it private (mode 600).
# To set a token, remove the leading "# " of its line and fill in the value.
# export GITHUB_TOKEN="github_pat_..."    # fine-grained, read-only
# export GITLAB_TOKEN="glpat-..."         # read_api scope only
# export GITLAB_URL="https://gitlab.com"  # only if your GitLab is not gitlab.com
# export CLICKUP_TOKEN="pk_..."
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

# copy_rendered <src> <dst>: copies one file. {{CLAUDE_HOME}} in it becomes the absolute path of ~/.claude
# (the agent hooks and the ticket flow need it). A changed file is kept as <dst>.bak.
copy_rendered() {
  local src=$1 dst=$2 rendered
  mkdir -p "$(dirname "$dst")"
  rendered="$(mktemp)"
  sed "s#{{CLAUDE_HOME}}#$HOME/.claude#g" "$src" > "$rendered"
  if [ -f "$dst" ] && ! cmp -s "$rendered" "$dst"; then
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
# A tf- command in ~/.claude/commands that ticket-flow/commands no longer has (an old command) is removed.
step_ticket_flow() {
  local src dst
  for src in "$SCRIPT_DIR"/ticket-flow/*; do
    if [ -f "$src" ]; then copy_rendered "$src" "$HOME/.claude/ticket-flow/$(basename "$src")"; fi
  done
  for src in "$SCRIPT_DIR"/ticket-flow/commands/tf-*.md; do
    copy_rendered "$src" "$HOME/.claude/commands/$(basename "$src")"
  done
  for dst in "$HOME"/.claude/commands/tf-*.md; do
    if [ -f "$dst" ] && [ ! -f "$SCRIPT_DIR/ticket-flow/commands/$(basename "$dst")" ]; then
      rm "$dst"
      echo "removed the old command $dst"
    fi
  done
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
