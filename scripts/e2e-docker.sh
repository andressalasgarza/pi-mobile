#!/usr/bin/env bash
# Run playwright e2e tests inside the official playwright container.
# Avoids needing `sudo apt install` for browser system libs on the host.
#
# Strategy:
#   - bind-mount the repo into /work
#   - bind-mount the host's bun binary into /usr/local/bin/bun (bun statically
#     links almost everything; only needs glibc, which the image has)
#   - run as the host user so test-results/ + snapshots stay owned by you
#   - --network host so the playwright webServer (127.0.0.1:PORT) is reachable
#     from the test runner without container DNS gymnastics
#   - reuse the image's prebaked /ms-playwright browser cache

set -euo pipefail

IMAGE="${PLAYWRIGHT_IMAGE:-mcr.microsoft.com/playwright:v1.58.2-noble}"
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BUN_BIN="${BUN_BIN:-$(command -v bun)}"

if [[ -z "${BUN_BIN}" || ! -x "${BUN_BIN}" ]]; then
  echo "error: cannot locate host bun binary; set BUN_BIN=/path/to/bun" >&2
  exit 1
fi

docker run --rm -i \
  --network host \
  -u "$(id -u):$(id -g)" \
  -e HOME=/tmp \
  -e PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
  -v "${REPO_DIR}:/work" \
  -v "${BUN_BIN}:/usr/local/bin/bun:ro" \
  -w /work \
  "${IMAGE}" \
  bash -c '
    set -euo pipefail
    # node_modules from the host is fine — bun reuses it; playwright finds
    # browsers via PLAYWRIGHT_BROWSERS_PATH baked into the image.
    bun run test:e2e "$@"
  ' -- "$@"
