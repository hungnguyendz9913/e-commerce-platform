#!/usr/bin/env bash
set -euo pipefail

# Keep the full suite and the independent gates on the same official runtime.
browser_options=(
  --rm --init --network host --ipc=host
  --volume "$PWD:/work" --workdir /work
  --env CI=true --env BASE_URL --env NX_DAEMON --env NX_NO_CLOUD
  --env NX_WORKSPACE_DATA_DIRECTORY=/tmp/shopvn-browser-nx
)
if [[ $# -eq 0 ]]; then
  docker run "${browser_options[@]}" "$PLAYWRIGHT_IMAGE" npm run e2e
else
  docker run "${browser_options[@]}" --env SHOPVN_E2E_REPORT_DIR "$PLAYWRIGHT_IMAGE" \
    ./node_modules/.bin/playwright test --config apps/web-e2e/playwright.config.ts "$@"
fi
