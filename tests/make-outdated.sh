#!/usr/bin/env bash
# Rolls a machine that install.sh --install set up back to older versions, so that
# install.sh --update has something to update. Only for the test container (Containerfile, stage
# test-update): it removes the newest versions.
#   Java <first of JAVA_VERSIONS>  the second-newest Temurin build (from Adoptium, SDKMAN lists only
#                                  the newest) is the default and JAVA_HOME_<version>; the newest is removed
#   Node                           the previous LTS version is the default; the newest LTS is removed
#   Python                         the previous minor version is python and python3; the newest is removed
#   uv, bun                        the previous release
#   ~/.bashrc                      as an older install.sh left it: its own lines, no shell/bashrc copy
set -euo pipefail
INSTALL_SH_NO_MAIN=1 . "$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/install.sh"   # PATH, settings, helpers

second_newest() { grep -E '^[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -n 2 | head -n 1; }   # of stable versions

step "Java ${JAVA_VERSIONS[0]}: the second-newest Temurin build"
load_sdkman
v="${JAVA_VERSIONS[0]}"
newest="$(latest_temurin "$v")"
case "$(dpkg --print-architecture)" in amd64) arch=x64 ;; arm64) arch=aarch64 ;; esac
release="$(curl -fsS "https://api.adoptium.net/v3/info/release_names?architecture=$arch&image_type=jdk&os=linux&release_type=ga&vendor=eclipse&sort_order=DESC&page_size=10&version=%5B$v%2C$((v + 1))%29" \
  | grep -oE '"jdk-[^"]+"' | sed -n 2p | tr -d '"')"             # for example jdk-26.0.2+10
[ -n "$release" ] || { echo "Adoptium lists no older Temurin $v build" >&2; exit 1; }
old_dir="$HOME/old-jdk/$release"
mkdir -p "$old_dir"
curl -fsSL "https://api.adoptium.net/v3/binary/version/${release//+/%2B}/linux/$arch/jdk/hotspot/normal/eclipse" \
  | tar -xz --strip-components=1 -C "$old_dir"
old_id="old-${release#jdk-}"                                     # a local SDKMAN version, for example old-26.0.2+10
run_sdk install java "$old_id" "$old_dir"
run_sdk default java "$old_id"
run_sdk uninstall java "$newest"
old_java_home="$(run_sdk home java "$old_id")"

step "Node: the previous LTS version"
eval "$(fnm env --shell bash)"
newest="$(fnm list | awk '/default/ {print $2; exit}')"
previous="$(fnm list-remote --lts | grep -oE '^v[0-9]+' | sort -uV | tail -n 2 | head -n 1)"   # for example v24
fnm install "$previous"
fnm default "$previous"
fnm uninstall "$newest"

step "Python: the previous minor version"
newest="$(latest_python)"                                        # for example 3.15
previous="${newest%.*}.$((${newest#*.} - 1))"
uv python install --default --preview-features python-install-default "$previous"
uv python uninstall "$newest"

step "uv: the previous release"
uv self update "$(curl -fsS https://pypi.org/pypi/uv/json | jq -r '.releases | keys[]' | second_newest)"

step "bun: the previous release"
curl -fsSL https://bun.sh/install | bash -s "bun-v$(curl -fsS https://registry.npmjs.org/bun | jq -r '.versions | keys[]' | second_newest)"

step "~/.bashrc as an older install.sh left it"
grep -vxF "$BASHRC_LINE" "$HOME/.bashrc" > "$HOME/.bashrc.tmp" || true
cat "$HOME/.bashrc.tmp" > "$HOME/.bashrc"
rm -f "$HOME/.bashrc.tmp"
rm -rf "$SETUP_DIR"                                      # no shell/bashrc copy, no env.d/
printf '%s\n' "${OLD_BASHRC_LINES[@]}" "export JAVA_HOME_$v=\"$old_java_home\"" >> "$HOME/.bashrc"
tail -n "$((${#OLD_BASHRC_LINES[@]} + 1))" "$HOME/.bashrc" | sed 's/^/  /'

step "now installed"
echo "  JAVA_HOME_$v -> $old_java_home"
echo "  java default -> $(readlink "$HOME/.sdkman/candidates/java/current")"
echo "  node $(fnm exec --using=default node -v)   python3 $("$HOME/.local/bin/python3" --version)   $(uv --version)   bun $(bun --version)"
