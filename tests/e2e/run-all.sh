#!/usr/bin/env bash
# Browser journeys against the production build. Needs Chrome at /usr/bin/google-chrome (or edit lib.mjs).
set -e
cd "$(dirname "$0")/../.."
npx vite build >/dev/null
npx vite preview --port 4173 --strictPort >/dev/null 2>&1 & PREVIEW=$!
trap 'kill $PREVIEW' EXIT
sleep 2
mkdir -p /tmp/shots
for f in food workout coaching recipe-offline; do echo "== $f"; node tests/e2e/$f.mjs; done
