#!/usr/bin/env bash
# Renews the Tailscale TLS cert into .tls/ and restarts pi-mobile if it changed.
# Idempotent: tailscale only re-issues when the cert is within ~30 days of expiry.
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TLS_DIR="${PROJECT_DIR}/.tls"
mkdir -p "${TLS_DIR}"

DOMAIN="$(tailscale status --json | python3 -c 'import json,sys;d=json.load(sys.stdin);print((d.get("CertDomains") or [""])[0])')"
if [[ -z "${DOMAIN}" || "${DOMAIN}" != *.ts.net ]]; then
  echo "could not determine cert domain from tailscale status" >&2
  exit 1
fi

CRT="${TLS_DIR}/${DOMAIN}.crt"
KEY="${TLS_DIR}/${DOMAIN}.key"

OLD_FP=""
if [[ -f "${CRT}" ]]; then
  OLD_FP="$(openssl x509 -in "${CRT}" -noout -fingerprint -sha256 2>/dev/null || true)"
fi

tailscale cert --cert-file "${CRT}" --key-file "${KEY}" "${DOMAIN}"

# Clean up stale certs from prior domains so server.ts picks the right one.
shopt -s nullglob
for f in "${TLS_DIR}"/*.crt "${TLS_DIR}"/*.key; do
  base="$(basename "${f}")"
  if [[ "${base}" != "${DOMAIN}.crt" && "${base}" != "${DOMAIN}.key" ]]; then
    echo "removing stale ${base}"
    rm -f "${f}"
  fi
done
shopt -u nullglob

NEW_FP="$(openssl x509 -in "${CRT}" -noout -fingerprint -sha256)"

if [[ "${OLD_FP}" != "${NEW_FP}" ]]; then
  echo "cert changed, restarting pi-mobile.service"
  systemctl --user restart pi-mobile.service
else
  echo "cert unchanged"
fi
