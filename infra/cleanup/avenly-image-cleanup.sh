#!/usr/bin/env bash
# Apaga da VM as versões antigas do app e o cache de construção que sobra. Fica a
# versão no ar e a anterior, para dar para voltar atrás. Banco, volumes, backups e
# imagens que não são do app nunca entram aqui.
#
#   avenly-image-cleanup.sh            limpa
#   avenly-image-cleanup.sh --dry-run  só diz o que faria
set -euo pipefail

PROJECT=wxictoixqkxp3uh2h9dgogmk
KEEP_PREVIOUS=1       # quantas versões além da que está no ar
KEEP_CACHE=6GB        # o cache recente deixa a próxima construção rápida

dry=false
[ "${1:-}" = "--dry-run" ] && dry=true
skip() { echo "nada feito: $1"; exit 0; }

coolify() { docker exec coolify-db sh -c "psql -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" -Atc \"$1\""; }

# Construção em andamento usa o cache e as imagens novas.
busy=$(coolify "select count(*) from application_deployment_queues where status in ('in_progress','queued')")
[ "$busy" = 0 ] || skip "há implantação em andamento"

# Versão que ainda não está de pé, ou duas ao mesmo tempo: pode ser preciso voltar.
running=$(docker ps -a --filter "label=com.docker.compose.project=$PROJECT" --format '{{.Image}} {{.Status}}')
[ -n "$running" ] || skip "nenhum contêiner do app"
if grep -qv '(healthy)$' <<< "$running"; then skip "algum serviço não está saudável"; fi
current=$(sed -E 's/^[^ ]+:([0-9a-f]{40}) .*/\1/' <<< "$running" | sort -u)
[[ "$current" =~ ^[0-9a-f]{40}$ ]] || skip "não há uma versão única no ar"

images=$(docker images --format '{{.Repository}}:{{.Tag}}' | grep -E "^${PROJECT}_[a-z-]+:[0-9a-f]{40}$" || true)
parts=$(grep -c ":$current$" <<< "$images" || true)
[ "$parts" -gt 0 ] || skip "as imagens da versão no ar não foram achadas"

# As anteriores, na ordem em que foram ao ar. Só serve a que está inteira.
keep=$current
kept=0
for version in $(coolify "select commit from application_deployment_queues where status = 'finished' order by id desc limit 60"); do
  [ "$kept" -lt "$KEEP_PREVIOUS" ] || break
  grep -q "$version" <<< "$keep" && continue
  [ "$(grep -c ":$version$" <<< "$images" || true)" -ge "$parts" ] || continue
  keep="$keep"$'\n'"$version"
  kept=$((kept + 1))
done
# Sem uma anterior conhecida, apagar tiraria o caminho de volta.
others=$(grep -v ":$current$" <<< "$images" || true)
if [ "$kept" = 0 ] && [ -n "$others" ]; then skip "não achei a versão anterior inteira"; fi

old=$(grep -vFf <(printf '%s\n' "$keep") <<< "$images" || true)
echo "ficam: $(cut -c1-8 <<< "$keep" | paste -sd' ')"
echo "saem: $(sed -E 's/.*:([0-9a-f]{8}).*/\1/' <<< "$old" | sort -u | paste -sd' ' | sed 's/^$/nenhuma/')"
echo "disco antes: $(df -h --output=pcent,avail / | tail -1)"
if $dry; then echo "ensaio: nada foi apagado"; exit 0; fi

# Sem --force: o Docker recusa imagem em uso, e a limpeza para aí.
if [ -n "$old" ]; then xargs docker rmi <<< "$old" > /dev/null; fi
docker builder prune --all --force --max-used-space "$KEEP_CACHE" | tail -1
echo "disco depois: $(df -h --output=pcent,avail / | tail -1)"
