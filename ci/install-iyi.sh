#!/usr/bin/env bash
# The pinned installer verifies SHA256SUMS before unpacking. Each failed
# download retries the whole verified installation; unverified bytes never run.
set -euo pipefail
prefix=${IYI_PREFIX:?IYI_PREFIX is required}
for attempt in 1 2 3 4; do
  if curl -fsSL https://raw.githubusercontent.com/iyilang/iyi/v0.22.0/install.sh | IYI_VERSION=0.22.0 IYI_PREFIX="$prefix" sh; then
    test -x "$prefix/bin/iyi"
    exit 0
  fi
  echo "iyi install attempt $attempt failed" >&2
  if (( attempt < 4 )); then sleep 20; fi
done
exit 1
