#!/usr/bin/env bash
set -euo pipefail

mkdir -p test-output
{
  printf 'Event %s, run %s, attempt %s\n' "$GITHUB_EVENT_NAME" "$GITHUB_RUN_ID" "$GITHUB_RUN_ATTEMPT"
  printf 'Checked-out commit %s\n' "$(git rev-parse HEAD)"
  printf 'Checked-out tree %s\n' "$(git rev-parse 'HEAD^{tree}')"
  printf 'Runner %s %s, image %s %s\n' "$RUNNER_OS" "$RUNNER_ARCH" "${ImageOS:-unknown}" "${ImageVersion:-unknown}"
  printf 'Node %s, npm %s\n' "$(node --version)" "$(npm --version)"
} | tee test-output/runtime.txt
