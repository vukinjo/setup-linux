# shellcheck shell=bash
# Group "Settings and folders": git settings and folders. install.sh loads this file.
# Installs nothing; changes:
#   git-defaults  git config --global: init.defaultBranch main, push.autoSetupRemote true,
#                 pull.rebase false, core.autocrlf input; only the ones that you have not set
#   projects-dir  the folder ~/projects

git_default() { git config --global --get "$1" >/dev/null || git config --global "$1" "$2"; }   # keeps your values

step_git_defaults() {
  git_default init.defaultBranch main
  git_default push.autoSetupRemote true
  git_default pull.rebase false
  git_default core.autocrlf input                        # no Windows line endings in commits
}

step_projects_dir() {
  mkdir -p "$HOME/projects"
}

check_git_defaults() {
  local k
  have git || { miss git; return 0; }
  for k in init.defaultBranch push.autoSetupRemote pull.rebase core.autocrlf; do
    git config --global --get "$k" >/dev/null 2>&1 || miss "git $k"
  done
}

check_projects_dir() { [ -d "$HOME/projects" ] || miss "~/projects"; }
