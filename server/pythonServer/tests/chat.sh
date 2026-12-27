#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $(docker context inspect --format '{{.Endpoints.docker.Host}}') == unix://* && -z ${DOCKER_HOST:-} ]]
mongo=$(docker run --pull=never --rm -d -p 127.0.0.1::27017 mongo:8.0 --replSet chat --bind_ip_all)
trap 'docker stop -t 2 "$mongo" ${cache:+"$cache"} >/dev/null' EXIT
cache=$(docker run --pull=never --rm -d -p 127.0.0.1::6379 redis:7.4-alpine)
export TEST_MONGO_PORT=$(docker port "$mongo" 27017/tcp | cut -d: -f2)
export TEST_CACHE_PORT=$(docker port "$cache" 6379/tcp | cut -d: -f2)
for _ in {1..20}; do
    if docker exec "$mongo" mongosh --quiet --eval 'rs.initiate({_id:"chat",members:[{_id:0,host:"localhost:27017"}]})' 2>/dev/null; then break; fi
    sleep 1
done
.venv/bin/python -m tests.chat
