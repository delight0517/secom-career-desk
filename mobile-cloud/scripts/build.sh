#!/usr/bin/env bash
set -euo pipefail
mkdir -p dist/server dist/.openai dist/drizzle
cp .openai/hosting.json dist/.openai/hosting.json
cp -R drizzle/. dist/drizzle/
node scripts/bundle.js
node --check dist/server/index.js
