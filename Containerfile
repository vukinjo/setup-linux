# Test image for setup.sh. The build is the test: it runs setup.sh on a clean Ubuntu 26.04, then
# tests/verify-install.sh, setup.sh --check and --install-missing. The build fails when a step of setup.sh or a check fails.
#   podman build -t setup-linux-test .                                 # install
#   podman build --target test-update -t setup-linux-test-update .     # install, then update
#   podman run --rm -it setup-linux-test                               # a shell in the installed machine
#   podman build --target clean -t setup-linux-clean .                 # only the clean machine, to run it yourself:
#   podman run --rm -it setup-linux-clean                              #   bash setup.sh --install
# The image holds a copy of the repo: rebuild after a change. The install runs again when a file changed.
# The container is not WSL: SETUP_WSL=1 makes setup.sh keep its WSL items, and one step checks that
# they are left out without it. The container has no wslpath and no systemd: the steps and checks that
# need them skip that part.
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
# a login sets USER; podman does not, and setup.sh needs it
ENV USER=ubuntu
# the container is not WSL: SETUP_WSL=1 keeps the WSL items in the test
ENV SETUP_WSL=1
WORKDIR /home/ubuntu/projects/setup-linux
COPY --chown=ubuntu:ubuntu . .

CMD ["bash", "setup.sh", "--install"]

# ---------------------------------------------------------------- installed: install, then check
FROM clean AS installed

# --check on the clean machine finds missing items (exit code 1); after the install it finds none
RUN bash setup.sh --check --all; test $? = 1
# not on WSL, the WSL items are left out
RUN SETUP_WSL= bash setup.sh --check --all | grep -q "Settings and folders" \
 && ! SETUP_WSL= bash setup.sh --check --all | grep -q -e wsl- -e ssh-keys
RUN bash setup.sh --install --all
RUN bash tests/verify-install.sh
RUN bash setup.sh --check --all

# --install-missing installs only the items with missing parts: jq and the Starship settings are taken
# away first. Not apt: starship needs it, but it is installed. After it, nothing is missing.
RUN sudo apt-get remove -y jq && rm ~/.config/starship.toml
RUN bash setup.sh --install-missing > /tmp/missing.log 2>&1 || { cat /tmp/missing.log; exit 1; }; \
    cat /tmp/missing.log; grep -qx "selected: jq starship " /tmp/missing.log
RUN bash setup.sh --check --all \
 && bash setup.sh --install-missing | grep -qx "nothing is missing: all selected items are installed"

# not on WSL: the native items, VS Code Insiders and its extensions, ClickUp, Slack, Bruno, JetBrains
# Toolbox and Ghostty. DONT_PROMPT_WSL_INSTALL: on the WSL kernel of the host, code-insiders asks a question
RUN export DONT_PROMPT_WSL_INSTALL=1 \
 && SETUP_WSL= bash setup.sh --install --only vscode-insiders,vscode-plugins,clickup,slack,bruno,jetbrains,ghostty \
 && SETUP_WSL= bash setup.sh --check --only vscode-insiders,vscode-plugins,clickup,slack,bruno,jetbrains,ghostty \
 && command -v code-insiders \
 && ~/.local/opt/ghostty/AppRun +version | grep -q '^Ghostty '   # code-insiders: not --version, on the WSL kernel of the host it asks a question

CMD ["bash", "-l"]

# ---------------------------------------------------------------- test-update: update the installed machine
FROM installed AS test-update

# 1. --update right after the install: every updater runs, and nothing in ~/.bashrc and in
#    ~/.config/setup-linux (the copy of shell/bashrc, env.d/) changes
RUN cp ~/.bashrc /tmp/bashrc.installed \
 && cp -r ~/.config/setup-linux /tmp/setup-linux.installed \
 && bash setup.sh --update \
 && diff -u /tmp/bashrc.installed ~/.bashrc \
 && diff -ru /tmp/setup-linux.installed ~/.config/setup-linux
RUN bash tests/verify-install.sh --update

# 2. --update from older versions: Java, Node, Python, uv and bun are rolled back first. The machine of
#    an older setup.sh has no env.d/, so java and wsl-settings are not complete: --install-missing first
RUN bash tests/make-outdated.sh
RUN bash setup.sh --install-missing
RUN bash setup.sh --update
RUN bash tests/verify-install.sh --update

# 3. --update updates only the items that are installed completely: jq is taken away first, so --update
#    does not select it and does not install it, and --update --only jq stops
RUN sudo apt-get remove -y jq
RUN bash setup.sh --update > /tmp/update.log 2>&1 || { cat /tmp/update.log; exit 1; }; \
    grep "^selected: " /tmp/update.log && ! grep "^selected: " /tmp/update.log | grep -q " jq " \
 && ! dpkg -s jq >/dev/null 2>&1
RUN ! bash setup.sh --update --only jq 2> /tmp/only.log && grep -q "not installed completely" /tmp/only.log

# 4. --update leaves out the "noupdate" items (projects-dir): it does not select them, and --only stops
RUN ! grep "^selected: " /tmp/update.log | grep -q " projects-dir "
RUN ! bash setup.sh --update --only projects-dir 2> /tmp/noupdate.log && grep -q "nothing to update" /tmp/noupdate.log

# ---------------------------------------------------------------- test: the default (last stage)
FROM installed AS test
