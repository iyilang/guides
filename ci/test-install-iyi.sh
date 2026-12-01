#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/bin"
cat >"$tmp/bin/curl" <<'FAKE'
#!/usr/bin/env bash
n=$(cat "$MOCK_COUNT" 2>/dev/null || echo 0)
n=$((n + 1))
printf '%s' "$n" >"$MOCK_COUNT"
if (( n <= MOCK_FAILS )); then exit 22; fi
printf '%s\n' '#!/bin/sh' 'test "$IYI_VERSION" = 0.22.0 || exit 1' 'mkdir -p "$IYI_PREFIX/bin"' 'printf "#!/bin/sh\\n" > "$IYI_PREFIX/bin/iyi"' 'chmod +x "$IYI_PREFIX/bin/iyi"'
FAKE
printf '%s\n' '#!/usr/bin/env bash' 'exit 0' >"$tmp/bin/sleep"
chmod +x "$tmp/bin/curl" "$tmp/bin/sleep"
export PATH="$tmp/bin:$PATH" MOCK_COUNT="$tmp/count" IYI_PREFIX="$tmp/prefix"
export MOCK_FAILS=2
IYI_INSTALLER="$root/ci/install-iyi.sh" bash -c 'sleep() { :; }; export -f sleep; source "$IYI_INSTALLER"'
[[ $(cat "$MOCK_COUNT") == 3 && -x "$IYI_PREFIX/bin/iyi" ]]
rm -rf "$IYI_PREFIX" "$MOCK_COUNT"
export MOCK_FAILS=4
if IYI_INSTALLER="$root/ci/install-iyi.sh" bash -c 'sleep() { :; }; export -f sleep; source "$IYI_INSTALLER"'; then
  echo 'Installer accepted four failed downloads' >&2
  exit 1
fi
[[ $(cat "$MOCK_COUNT") == 4 && ! -e "$IYI_PREFIX/bin/iyi" ]]
echo 'Installer retries a failed fetch and fails after exhausting attempts.'
