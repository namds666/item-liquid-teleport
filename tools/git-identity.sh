#!/bin/bash
# Pins this clone to the namds666 GitHub account: commit author, SSH push key and SSH commit signature.
# Run once per clone: bash tools/git-identity.sh
set -e
root=$(git rev-parse --show-toplevel)
key="$HOME/.ssh/id_ed25519_namds666"
[ -f "$key" ] && [ -f "$key.pub" ] || { echo "git-identity: $key(.pub) not found" >&2; exit 1; }
g() { git -C "$root" config --local "$@"; }
g user.name "Duong Son Nam"
g user.email "namds666@gmail.com"
g core.sshCommand "ssh -i ~/.ssh/id_ed25519_namds666 -o IdentitiesOnly=yes"
g gpg.format ssh
g user.signingkey "$key.pub"
g commit.gpgsign true
g tag.gpgsign true
g gpg.ssh.allowedSignersFile "$root/tools/allowed-signers"
g core.hooksPath .githooks
url=$(git -C "$root" remote get-url origin)
case "$url" in *namds666/item-liquid-teleport*) ;; *) echo "git-identity: origin is $url, expected namds666/item-liquid-teleport" >&2; exit 1;; esac
"$root/tools/check-git-identity.sh" && echo "git-identity: ok"
