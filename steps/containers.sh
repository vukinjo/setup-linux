# shellcheck shell=bash
# Group "Containers": Podman, set up for the tools that expect Docker. setup.sh loads this file.
# Installs:
#   podman  podman, podman-compose ("podman compose") and podman-docker (a "docker" command), with
#           apt and sudo; /etc/containers/nodocker (no "Emulate Docker CLI" message);
#           ~/.config/containers/registries.conf.d/00-shortnames.conf (short image names such as
#           postgres:16 resolve to docker.io); turns on the Podman socket (the Docker API for
#           Testcontainers and IDEs) when systemd runs. shell/bashrc sets DOCKER_HOST to the socket.

# podman-compose makes "podman compose" work; podman-docker adds a "docker" command that runs podman
step_podman() {
  sudo apt-get install -y podman podman-compose podman-docker
  sudo mkdir -p /etc/containers
  sudo touch /etc/containers/nodocker                    # "docker" does not print "Emulate Docker CLI using podman"
  # short image names (postgres:16) resolve to docker.io (docker.io/library/postgres:16)
  mkdir -p "$HOME/.config/containers/registries.conf.d"
  echo 'unqualified-search-registries = ["docker.io"]' > "$HOME/.config/containers/registries.conf.d/00-shortnames.conf"
  # The Docker API for Testcontainers and IDEs: Podman's socket, started by systemd when a tool connects.
  # shell/bashrc sets DOCKER_HOST when the socket exists.
  if systemctl --user show-environment >/dev/null 2>&1; then
    systemctl --user enable --now podman.socket
  else
    warn "note: systemd is not running, so the Podman socket for Docker tools is off.$(is_wsl && echo " The wsl-settings step turns systemd on: restart WSL, then run this script again.")"
  fi
}

check_podman() {
  need_pkg podman podman-compose podman-docker
  need_file /etc/containers/nodocker
  need_file "$HOME/.config/containers/registries.conf.d/00-shortnames.conf"
  if ! systemctl --user show-environment >/dev/null 2>&1; then
    NOTE="systemd is not running: did not check the Podman socket"
  elif ! systemctl --user is-enabled podman.socket >/dev/null 2>&1; then
    miss "the Podman socket"
  fi
}
