#!/usr/bin/env bash
# Trae main y, si cambió la carpeta servidor/, vuelve a instalar y aplica deseado.conf. Lo llama systemd cada
# 10 minutos (vintage-al-dia.timer). Así el servidor se administra por PR, sin entrar a la máquina.
set -euo pipefail
REPO=${VINTAGE_REPO_SERVIDOR:-/opt/amadolibros-web}
MARCA=${VINTAGE_MARCA:-/var/lib/vintage/servidor-aplicado}
exec 9>"${MARCA}.lock"
flock -n 9 || exit 0
cd "$REPO"
git fetch -q --depth=1 origin main
NUEVO=$(git rev-parse "FETCH_HEAD:servidor")
[ "$NUEVO" != "$(cat "$MARCA" 2>/dev/null || true)" ] || exit 0
git checkout -q --force --detach FETCH_HEAD
echo "Cambió servidor/ ($(git rev-parse --short HEAD)): se reinstala."
bash servidor/instalar.sh
echo "$NUEVO" > "$MARCA"
