#!/bin/bash
# Runs the Etchy payout index job from this Mac against the test site (same database as prod), with the key from secrets.json.
#   bash tools/etchy-local.sh               up to 25 minutes, continues where it stopped
#   MAX_MIN=60 bash tools/etchy-local.sh    a longer first run
cd "$(dirname "$0")/.."
k(){ python3 -c "import json;print(json.load(open('secrets.json')).get('$1',''))"; }
export SITE=${SITE:-https://kickback-test.pages.dev} YIELD_KEY=$(k YIELD_KEY) MAX_MIN=${MAX_MIN:-25}
export NODE_OPTIONS="--dns-result-order=ipv4first"
{ echo "===== run $(date "+%Y-%m-%d %H:%M")"; node tools/etchy-job.mjs; } 2>&1 | tee -a "Claude outputs/etchy_job_log.txt"
