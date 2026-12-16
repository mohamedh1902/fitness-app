#!/usr/bin/env bash
# Builds with a simulated Supabase project and runs the account journeys.
set -e
cd "$(dirname "$0")/../.."
VITE_SUPABASE_URL=https://mockproj.supabase.co VITE_SUPABASE_KEY=sb_publishable_test_key_for_e2e_only npx vite build --outDir /tmp/dist-auth >/dev/null
npx vite preview --outDir /tmp/dist-auth --port 4174 --strictPort --bypass-lock >/dev/null 2>&1 & PREVIEW=$!
trap 'kill $PREVIEW' EXIT
sleep 2
mkdir -p /tmp/shots-auth
[ -z "$ONLY" ] && node tests/e2e/auth.mjs
node tests/e2e/auto-health.mjs
