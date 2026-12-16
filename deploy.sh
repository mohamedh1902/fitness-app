#!/usr/bin/env bash
# Build and publish dist/ to the gh-pages branch (GitHub Pages serves it).
set -euo pipefail
cd "$(dirname "$0")"
npx tsc -b && npx vite build --mode pages
touch dist/.nojekyll
SHA=$(git rev-parse --short HEAD)
TMP=$(mktemp -d)
cp -r dist/. "$TMP"
cd "$TMP"
git init -q -b gh-pages
git add -A
git -c user.name="Claude" -c user.email="noreply@anthropic.com" commit -qm "Deploy $SHA"
git remote add origin https://github.com/mohamedh1902/fitness-app
git push -q -f origin gh-pages
echo "deployed $SHA"
