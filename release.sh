#!/bin/bash
# Uploads generator/ to the S3 bucket. Static files only, so there's no build
# step. CloudFront uses the managed CachingDisabled policy for now, so new files
# are served right away with no invalidation. If caching goes back on
# (CachingOptimized), invalidate after a release:
#   aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION_ID" --paths "/*"
#
# Reads BUCKET from deploy/local/release.env (gitignored, written in
# DEPLOYMENT_STEPS.md step 6) unless it is already set.
set -euo pipefail
cd "$(dirname "$0")"

if [ -f deploy/local/release.env ]; then
  # shellcheck disable=SC1091
  source deploy/local/release.env
fi
: "${BUCKET:?BUCKET is not set (see DEPLOYMENT_STEPS.md step 6)}"

# no-cache: browsers check for a newer copy on every visit (cheap: small files,
# answered with 304 when unchanged), so a release shows up on the next reload.
aws s3 sync generator/ "s3://${BUCKET}/" --delete \
  --exclude ".DS_Store" --cache-control "no-cache" --no-cli-pager
