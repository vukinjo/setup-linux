# Test image for install.sh. The build is the test: it runs install.sh on a clean Ubuntu 26.04, then
# tests/verify-install.sh. The build fails when a step of install.sh or a check fails.
#   podman build -t setup-linux-test .                                 # install, as the host (WSL on WSL)
#   podman build --target test-linux -t setup-linux-test-linux .       # install, as native Linux, also on WSL
#   podman build --target test-update -t setup-linux-test-update .     # install, then update
#   podman run --rm -it setup-linux-test                               # a shell in the installed machine
#   podman build --target clean -t setup-linux-clean .                 # only the clean machine, to run it yourself:
#   podman run --rm -it setup-linux-clean                              #   bash install.sh --install
# The image holds a copy of the repo: rebuild after a change. The install runs again when a file changed.
# On a WSL host the container sees the WSL kernel, so install.sh takes its WSL path there. The
# test-linux stage hides it: install.sh finds WSL by "microsoft" in /proc/version, and that stage
# mounts tests/proc-version-linux over it for the install and the checks (not for "podman run").
# Without --target, podman builds the last stage (test) and only the stages it needs.

# ---------------------------------------------------------------- clean: a fresh Ubuntu with a sudo user
FROM docker.io/library/ubuntu:26.04 AS clean

# What a fresh Ubuntu install has and the base image does not: sudo (sudo-rs, the 26.04 default).
# apt never asks questions: sudo resets the environment, so DEBIAN_FRONTEND would not reach apt.
RUN echo 'debconf debconf/frontend select Noninteractive' | debconf-set-selections \
 && apt-get update \
 && apt-get install -y sudo \
 && rm -rf /var/lib/apt/lists/*

# The image's "ubuntu" user (uid 1000, in the sudo group), without a password prompt.
RUN echo 'ubuntu ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/ubuntu \
 && chmod 440 /etc/sudoers.d/ubuntu

USER ubuntu
# a login sets USER; podman does not, and install.sh needs it
ENV USER=ubuntu
WORKDIR /home/ubuntu/projects/setup-linux
COPY --chown=ubuntu:ubuntu . .

CMD ["bash", "install.sh", "--install"]

# ---------------------------------------------------------------- test-linux: install as native Linux
FROM clean AS test-linux

RUN --mount=type=bind,source=tests/proc-version-linux,target=/proc/version bash install.sh --install
RUN --mount=type=bind,source=tests/proc-version-linux,target=/proc/version bash tests/verify-install.sh

CMD ["bash", "-l"]

# ---------------------------------------------------------------- installed: install, then check
FROM clean AS installed

RUN bash install.sh --install
RUN bash tests/verify-install.sh

CMD ["bash", "-l"]

# ---------------------------------------------------------------- test-update: update the installed machine
FROM installed AS test-update

# 1. --update right after the install: every updater runs, and nothing in ~/.bashrc and in
#    ~/.config/setup-linux (the copy of shell/bashrc, env.d/) changes
RUN cp ~/.bashrc /tmp/bashrc.installed \
 && cp -r ~/.config/setup-linux /tmp/setup-linux.installed \
 && bash install.sh --update \
 && diff -u /tmp/bashrc.installed ~/.bashrc \
 && diff -ru /tmp/setup-linux.installed ~/.config/setup-linux
RUN bash tests/verify-install.sh --update

# 2. --update from older versions: Java, Node, Python, uv and bun are rolled back first
RUN bash tests/make-outdated.sh
RUN bash install.sh --update
RUN bash tests/verify-install.sh --update

# ---------------------------------------------------------------- test: the default (last stage)
FROM installed AS test
