#!/usr/bin/env bash
set -euo pipefail
audit_tmp=$(mktemp -d -t ai-track-audit.XXXXXX)
printf '%s\n' "$audit_tmp" > /tmp/ai-track-active-audit
mkdir -p "$audit_tmp"/{frontend,backend,vendor}
cp -r frontend/{src,public,index.html,tsconfig.json} "$audit_tmp/frontend/"
cp -r backend/{src,scripts,content,wrangler.jsonc,tsconfig.json} "$audit_tmp/backend/"
cp -r package.json package-lock.json shared "$audit_tmp/"
ln -s "$PWD/vendor/ai-engineering-from-scratch" "$audit_tmp/vendor/ai-engineering-from-scratch"
(cd "$audit_tmp" && npm ci --no-audit --no-fund && npm run check && npm run deploy:check)
