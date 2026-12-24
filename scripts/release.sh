#!/usr/bin/env bash
# Release pre-flight checklist. This script does NOT publish, push or tag anything.
#
# It verifies the working tree and version consistency, runs the same gates as the publish
# workflow, and then prints the commands you run yourself. Publishing happens in
# .github/workflows/publish.yml (npm trusted publishing with provenance) when the GitHub
# release is created.
#
# Usage: scripts/release.sh [--verify-only] [--skip-tarball]
set -euo pipefail
cd "$(dirname "$0")/.."

skip_tarball=false
verify_only=false
for arg in "$@"; do
  case "$arg" in
    --verify-only) verify_only=true ;;
    --skip-tarball) skip_tarball=true ;;
    *)
      echo "Unknown argument: $arg" >&2
      echo "Usage: scripts/release.sh [--verify-only] [--skip-tarball]" >&2
      exit 2
      ;;
  esac
done

fail() {
  echo "ERROR: $*" >&2
  exit 1
}

VERSION=$(node -p "require('./package.json').version")
NAME=$(node -p "require('./package.json').name")
LOCK_VERSION=$(node -p "require('./package-lock.json').version")
LOCK_ROOT_VERSION=$(node -p "require('./package-lock.json').packages[''].version")
JSR_VERSION=$(node -p "require('./jsr.json').version")
TAG="v$VERSION"
echo "Pre-flight for $NAME@$VERSION"

echo "==> Version consistency"
[ "$LOCK_VERSION" = "$VERSION" ] || fail "package-lock.json version ($LOCK_VERSION) differs from package.json ($VERSION)"
[ "$LOCK_ROOT_VERSION" = "$VERSION" ] || fail "package-lock.json root package version ($LOCK_ROOT_VERSION) differs from package.json ($VERSION)"
[ "$JSR_VERSION" = "$VERSION" ] || fail "jsr.json version ($JSR_VERSION) differs from package.json ($VERSION)"
grep -Eq "^## ${VERSION//./\\.}([[:space:]]|$)" CHANGELOG.md || fail "CHANGELOG.md has no '## $VERSION' heading"

node scripts/release-gates.mjs
if ! $verify_only; then
  echo "==> Working tree and tag"
  [ -z "$(git status --porcelain)" ] || fail "working tree is not clean: commit or stash your changes first"
  branch=$(git rev-parse --abbrev-ref HEAD)
  [ "$branch" = "master" ] || fail "release from master (current branch: $branch)"
  if git rev-parse -q --verify "refs/tags/$TAG" >/dev/null; then
    fail "tag $TAG already exists"
  fi

  echo "==> Registry"
  node scripts/verify-release-registry.mjs

  npm ci
fi

export PRECISEKIT_REQUIRE_BROWSER=1
gates=$(node scripts/release-gates.mjs list)
while IFS= read -r gate; do
  if [[ $gate == test:tarball ]] && $skip_tarball; then
    echo "NOT RUN: tarball verification"
    continue
  fi
  if [[ $gate == test:deno ]] && ! command -v deno >/dev/null; then
    fail "NOT RUN: Deno and JSR dry run require Deno in CI"
  fi
  npm run "$gate"
done <<< "$gates"
if $skip_tarball; then fail "Incomplete release verification"; fi
if $verify_only; then
  echo "Local verification complete. Registry, tag, exact SHA, CodeQL and runtime matrix require release CI."
  exit 0
fi
[ -z "$(git status --porcelain)" ] || fail "gates changed the working tree: review 'git status' and commit or discard the changes"

PRERELEASE_FLAG=""
if [[ "$VERSION" == *-* ]]; then
  PRERELEASE_FLAG=" --prerelease"
fi

cat <<MSG

All pre-flight checks passed for $NAME@$VERSION. Nothing was pushed, tagged or published.

Run these yourself, in order:

  git push origin master
  git tag -a $TAG -m "$NAME $VERSION"
  git push origin $TAG
  gh release create $TAG${PRERELEASE_FLAG} --verify-tag --title "$TAG" --notes-from-tag

Creating the release triggers .github/workflows/publish.yml, which re-runs the gates and
publishes with npm provenance (pre-releases publish to npm dist-tag 'next'; stable releases to 'latest'). Prerequisites (one time): npm trusted publisher registration
for publish.yml / environment 'npm', and a GitHub environment named 'npm'. See the header of
.github/workflows/publish.yml.
MSG
