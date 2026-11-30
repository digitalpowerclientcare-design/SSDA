#!/usr/bin/env bash
# Builds the site and prepares the deploy commit on gh-pages. It does NOT push.
#
#   scripts/deploy.sh "short description of this deploy"
#
# 1. Checks you are on main with every source change committed.
# 2. Runs the build (which also refreshes src/data/sitemap-lastmod.json) and commits that file on main if it changed.
# 3. Copies dist/ into a temporary gh-pages worktree (CNAME, .nojekyll and .git are left alone), commits, removes the worktree.
# 4. Prints the two push commands for the owner. After the site is live, run: node scripts/indexnow.mjs
#
# Never prints the git remote (its address holds a token).
set -euo pipefail

msg="${1:-}"
if [[ -z "$msg" ]]; then echo "Usage: scripts/deploy.sh \"short description of this deploy\"" >&2; exit 1; fi

repo="$(cd "$(dirname "$0")/.." && pwd)"
cd "$repo"

branch="$(git rev-parse --abbrev-ref HEAD)"
if [[ "$branch" != "main" ]]; then echo "deploy: switch to main first (now on $branch)." >&2; exit 1; fi

dirty="$(git status --porcelain --untracked-files=all | grep -v ' src/data/sitemap-lastmod.json$' || true)"
if [[ -n "$dirty" ]]; then
  echo "deploy: commit or remove these changes first:" >&2
  echo "$dirty" >&2
  exit 1
fi

echo "deploy: building"
npm run build

if [[ -n "$(git status --porcelain -- src/data/sitemap-lastmod.json)" ]]; then
  git add src/data/sitemap-lastmod.json
  git commit -q -m "Sitemap dates: $msg"
  echo "deploy: committed new sitemap dates on main"
fi

tmp="$(mktemp -d "${TMPDIR:-/tmp}/ssda-gh-pages.XXXXXX")"
cleanup() { git -C "$repo" worktree remove --force "$tmp" 2>/dev/null || true; rm -rf "$tmp"; }
trap cleanup EXIT

git worktree add -q "$tmp" gh-pages
# --checksum: compare by content. Without it rsync skips a file whose size and modification second match,
# which left pages pointing at a deleted CSS file once (30 Nov 2026).
rsync -a --checksum --delete --exclude .git --exclude CNAME --exclude .nojekyll dist/ "$tmp"/
if ! diff -rq -x .git -x CNAME -x .nojekyll dist "$tmp" >/dev/null; then
  echo "deploy: the gh-pages copy does not match dist/. Stopping, nothing committed:" >&2
  diff -rq -x .git -x CNAME -x .nojekyll dist "$tmp" | head -20 >&2
  exit 1
fi
git -C "$tmp" add -A
if git -C "$tmp" diff --cached --quiet; then
  echo "deploy: the built site is the same as gh-pages; nothing to commit there."
else
  git -C "$tmp" commit -q -m "Deploy: $msg"
  echo "deploy: committed on gh-pages: $(git -C "$tmp" log -1 --format='%h %s')"
  git -C "$tmp" show --stat --format= HEAD | tail -1
fi

echo
echo "main     $(git rev-parse --short main)   origin/main     $(git rev-parse --short origin/main)"
echo "gh-pages $(git rev-parse --short gh-pages)   origin/gh-pages $(git rev-parse --short origin/gh-pages)"
echo
echo "Owner, run these two commands (the site changes only after the second):"
echo "  git -C $repo push origin main"
echo "  git -C $repo push origin gh-pages"
echo
echo "After the site is live: node scripts/indexnow.mjs   (add --dry-run first to see the list)"
