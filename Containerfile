# Test image for install.sh. The build is the test: it runs install.sh --install on a clean Ubuntu 26.04,
# then tests/verify-install.sh. The build fails when a step of install.sh or a check fails.
#   podman build -t setup-linux-test .                          # the test
#   podman build --target test-linux -t setup-linux-test-linux .   # the test as native Linux, also on WSL
#   podman run --rm -it setup-linux-test                        # a shell in the installed machine
#   podman build --target clean -t setup-linux-clean .          # only the clean machine, to run it yourself:
#   podman run --rm -it setup-linux-clean                       #   bash install.sh --install
# The image holds a copy of the repo: rebuild after a change. The install runs again when a file changed.
# On a WSL host the container sees the WSL kernel, so install.sh takes its WSL path there. The
# test-linux stage hides it: install.sh finds WSL by "microsoft" in /proc/version, and that stage
# mounts tests/proc-version-linux over it for the install and the checks (not for "podman run").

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

# ---------------------------------------------------------------- test-linux: the same as native Linux
FROM clean AS test-linux

RUN --mount=type=bind,source=tests/proc-version-linux,target=/proc/version bash install.sh --install
RUN --mount=type=bind,source=tests/proc-version-linux,target=/proc/version bash tests/verify-install.sh

CMD ["bash", "-l"]

# ---------------------------------------------------------------- test: install, then check (the default)
FROM clean AS test

RUN bash install.sh --install
RUN bash tests/verify-install.sh

CMD ["bash", "-l"]
