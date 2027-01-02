#!/usr/bin/env bash
# Run as a regular local user. No application database, mail or Redis credentials are used.
set -euo pipefail
cd "$(dirname "$0")/.."
for program in mysqld redis-server node; do command -v "$program" >/dev/null; done
work=$(mktemp -d /tmp/echo-notifications.XXXXXXXX)
cleanup() {
    for pid in "${mysql_pid:-}" "${redis_pid:-}"; do
        if [[ -n "$pid" ]]; then
            kill "$pid" 2>/dev/null || true
            wait "$pid" || true
        fi
    done
    rm -rf -- "$work"
}
trap cleanup EXIT
mysql_opts=(--no-defaults "--datadir=$work/mysql" "--log-error=$work/mysql.log" --secure-file-priv=NULL)
mysqld "${mysql_opts[@]}" --initialize-insecure
mysqld "${mysql_opts[@]}" --skip-networking --mysqlx=off --skip-log-bin \
    --socket="$work/mysql.sock" --pid-file="$work/mysql.pid" &
mysql_pid=$!
redis-server --port 0 --unixsocket "$work/redis.sock" --unixsocketperm 700 \
    --dir "$work" --save '' --appendonly no --logfile "$work/redis.log" &
redis_pid=$!
for ((attempt=0; attempt<200; attempt++)); do
    if [[ -S "$work/redis.sock" ]] && grep -q 'ready for connections' "$work/mysql.log"; then
        if [[ "${1:-}" == "--network" ]]; then
            NOTIFICATION_TEST_DIR="$work" DOTENV_CONFIG_PATH=/dev/null node scripts/networkChecks.js
        elif [[ "${1:-}" == "--eligibility" ]]; then
            NOTIFICATION_TEST_DIR="$work" DOTENV_CONFIG_PATH=/dev/null node scripts/eligibilityChecks.js
        elif [[ "${1:-}" == "--events" ]]; then
            NOTIFICATION_TEST_DIR="$work" DOTENV_CONFIG_PATH=/dev/null node scripts/eventChecks.js
        elif [[ "${1:-}" == "--articles" ]]; then
            NOTIFICATION_TEST_DIR="$work" DOTENV_CONFIG_PATH=/dev/null node scripts/articleChecks.js
        elif [[ "${1:-}" == "--two-factor" ]]; then
            NOTIFICATION_TEST_DIR="$work" node scripts/twoFactorChecks.js
        else
            NOTIFICATION_TEST_DIR="$work" node scripts/notificationChecks.js
        fi
        exit 0
    fi
    sleep 0.1
done
echo 'Disposable MySQL or Redis failed to start' >&2
exit 1
