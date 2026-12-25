#!/usr/bin/env bash
# Prepares the private repository of the articles, and can be run again after a change:
#   scripts/articles-repo/setup.sh neverclear86/lina-articles
# It puts README.md and publish.yml in place and keeps the commit statuses, which tell the writing
# page how a run ended, for 400 days instead of 90. Needs `gh` signed in as the owner, with the
# `workflow` scope. The repository must exist and have a first commit on `main`.
set -euo pipefail

repo=${1:?usage: setup.sh <owner>/<repository>}
here=$(dirname "$(readlink -f "$0")")

if [ "$(gh api "repos/$repo" --jq .private)" != true ]; then
  echo "$repo is not private." >&2
  exit 1
fi

gh api -X PUT "repos/$repo/actions/permissions/artifact-and-log-retention" -F days=400

# put <path in the repository> <local file>: writes the file unless it is already the same.
put() {
  local sha
  sha=$(gh api "repos/$repo/contents/$1?ref=main" --jq .sha 2>/dev/null || true)
  if [ "$sha" = "$(git hash-object "$2")" ]; then
    echo "$1: unchanged"
    return
  fi
  # `gh api` prints the error body on a 404, so only a SHA counts.
  [[ $sha =~ ^[0-9a-f]{40}$ ]] || sha=
  gh api -X PUT "repos/$repo/contents/$1" --silent \
    -f branch=main -f message="Update $1"$'\n\n[skip ci]' \
    -f content="$(base64 -w0 "$2")" ${sha:+-f sha="$sha"}
  echo "$1: written"
}

put README.md "$here/README.md"
put .github/workflows/publish.yml "$here/publish.yml"
