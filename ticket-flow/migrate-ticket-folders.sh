#!/usr/bin/env bash
# Moves the work folder of the ticket flow from ~/ticket-flow to ~/projects/ticket-flow-tickets, as one
# folder with all its content (also .git, when the folder is a git repository).
# The ticket-flow item of setup.sh runs it when ~/ticket-flow exists. To run it by hand:
#   bash ~/.claude/ticket-flow/migrate-ticket-folders.sh
# It stops when ~/projects/ticket-flow-tickets already exists: it never merges or overwrites. In the moved
# HTML, Markdown and shell files, the relative links to ~/.claude become absolute, and old ~/ticket-flow
# paths become new.
set -euo pipefail

old="$HOME/ticket-flow"
new="$HOME/projects/ticket-flow-tickets"

if [ ! -d "$old" ]; then
  echo "Nothing to move: $old does not exist."
  exit 0
fi
if [ -e "$new" ]; then
  echo "Not moved: $new already exists. Move the content of $old into it by hand, then delete $old." >&2
  exit 1
fi

mkdir -p "$(dirname "$new")"
mv "$old" "$new"
# plan.html links ../../.claude/, a follow-up ../../../.claude/; both become $HOME/.claude/.
find "$new" -name .git -prune -o -type f \( -name '*.html' -o -name '*.md' -o -name '*.sh' \) -print0 |
  xargs -0 -r sed -i -E "s#(href|src)=\"(\.\./)+\.claude/#\1=\"$HOME/.claude/#g; s#$HOME/ticket-flow/#$new/#g; s#~/ticket-flow/#~/projects/ticket-flow-tickets/#g"
echo "Moved $old to $new."
if [ -d "$new/.git" ]; then
  echo "It is a git repository: the links in its files changed. Check and commit them: git -C '$new' status"
fi
