# shellcheck shell=bash
# Group "Claude Code": the CLI, the global configuration and the plugins. install.sh loads this file.
# Installs (as you, no sudo):
#   secrets         ~/.config/secrets.env (mode 600) for the agent tokens; never changed once it exists
#   claude          Claude Code in ~/.local/bin
#   claude-config   everything in claude/ copied to ~/.claude: CLAUDE.md, rules, agents, the API clients
#                   of the agents, hooks, settings.json (a changed file is kept as <file>.bak)
#   agent-hooks     installs nothing: runs the self-checks of the agent hooks, notes missing tokens
#   claude-plugins  the plugins ponytail, rust-analyzer-lsp and egm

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

# Copies everything in ./claude (next to this script) into ~/.claude. {{CLAUDE_HOME}} in a file
# becomes the absolute path of ~/.claude (the agent hooks need it). A changed file is kept as <file>.bak.
step_claude_config() {
  if [ ! -d "$SCRIPT_DIR/claude" ]; then echo "no claude/ folder next to the script: nothing to copy"; return 0; fi
  local src dst rendered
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
