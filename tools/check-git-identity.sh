#!/bin/bash
# Refuses a commit or push unless this clone is pinned to the namds666 GitHub account (tools/git-identity.sh).
root=$(git rev-parse --show-toplevel)
c() { git -C "$root" config --local --get "$1"; }
bad=""
[ "$(c user.email)" = "namds666@gmail.com" ] || bad="$bad user.email"
[ "$(c user.name)" = "Duong Son Nam" ] || bad="$bad user.name"
[[ "$(c core.sshCommand)" == *id_ed25519_namds666* ]] || bad="$bad core.sshCommand"
[ "$(c gpg.format)" = "ssh" ] || bad="$bad gpg.format"
[[ "$(c user.signingkey)" == *id_ed25519_namds666.pub ]] || bad="$bad user.signingkey"
[ "$(c commit.gpgsign)" = "true" ] || bad="$bad commit.gpgsign"
[[ "$(git -C "$root" remote get-url origin)" == *namds666/item-liquid-teleport* ]] || bad="$bad origin"
if [ -n "$bad" ]; then
  echo "git identity: this clone is not pinned to the namds666 GitHub SSH key (wrong:$bad). Run: bash tools/git-identity.sh" >&2
  exit 1
fi
