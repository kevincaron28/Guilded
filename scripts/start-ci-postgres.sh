#!/usr/bin/env bash
# The disposable PostgreSQL 18 for the quality checks (quality.yml), on 127.0.0.1:5432.
# It was a workflow "service", which pulls from one place only: Amazon's public registry answered "Data limit exceeded" to
# 7 runs between 22 and 25 December 2026, and Docker Hub 429 on 16 December, so checks went red with nothing wrong in the code.
# The same official image is on three registries, so the next one is tried when one refuses.
set -uo pipefail
IMAGES=(public.ecr.aws/docker/library/postgres:18-alpine mirror.gcr.io/library/postgres:18-alpine docker.io/library/postgres:18-alpine)
ROUNDS=${ROUNDS:-2}; PAUSE_S=${PAUSE_S:-10}; READY_TRIES=${READY_TRIES:-60}
image=""
for ((round = 1; round <= ROUNDS; round++)); do
  for i in "${IMAGES[@]}"; do
    if timeout 120 docker pull -q "$i"; then image=$i; break 2; fi
    echo "Could not pull $i (round $round of $ROUNDS)"
  done
  ((round < ROUNDS)) && sleep "$PAUSE_S"
done
[[ -n "$image" ]] || { echo "::error::No registry served the PostgreSQL image."; exit 1; }
docker run -d --name guilded-ci-postgres -p 127.0.0.1:5432:5432 \
  -e POSTGRES_DB=guilded_release_test -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres "$image" >/dev/null || exit 1
for ((try = 1; try <= READY_TRIES; try++)); do
  # Over TCP: while the image sets itself up, it runs a first server on its socket only.
  if docker exec guilded-ci-postgres pg_isready -q -h 127.0.0.1 -U postgres -d guilded_release_test; then echo "PostgreSQL is ready ($image)."; exit 0; fi
  sleep 1
done
docker logs guilded-ci-postgres | tail -20
echo "::error::PostgreSQL didn't start."; exit 1
