#!/usr/bin/env bash
# Resolve the same checker for Domain, downstream projects and CI. Keep a
# cold build local to the checkout; never install into the user's PATH.
set -euo pipefail

if [[ -z "${TLA_CHECKER:-}" ]]; then
  revision=fa358130f6278257a5e29f9367006aecb8e8f2f8
  root="$(cd "$(dirname "$0")"/../../../crates && pwd)/target/everystate-$revision"
  TLA_CHECKER="$root/bin/everystate"
  if [[ ! -x "$TLA_CHECKER" ]]; then
    cargo install --locked --git https://github.com/mattzcarey/everystate.git \
      --rev "$revision" --root "$root" everystate
  fi
fi
export TLA_CHECKER
exec "$@"
