#!/usr/bin/env bash
# Runs on the server at the end of deploy.sh. nginx keeps the previous copy of a page and serves
# it to the first visitor after a deploy (often a search robot); images from public/ stay for a day.
# Drops everything of the blog from the nginx cache except hashed /_next/static files, which open
# tabs still need, then requests every page of the sitemap once.
set -euo pipefail

SITE="${SITE:-https://blog.aisolution.uz}"
APP="${APP:-http://127.0.0.1:3002}"   # port of the pm2 app, the same as in the nginx upstream
CACHE_DIR="${CACHE_DIR:-/var/cache/nginx/blog}"

curl -fsS --retry 30 --retry-delay 1 --retry-connrefused --max-time 10 -o /dev/null "$APP/ru"

if [ -d "$CACHE_DIR" ]; then
  # every cache file has a "KEY: ..." line near its start
  find "$CACHE_DIR" -type f -print0 | xargs -0 -r grep -LaE -m1 '^KEY: .*/_next/static/' | xargs -r -d '\n' rm -f || true
fi

urls="$(curl -fsS --max-time 30 "$SITE/sitemap.xml" | grep -oE '<loc>[^<]+' | sed 's/<loc>//')"
total=0; failed=0
for url in $urls; do
  total=$((total + 1))
  curl -fsS --max-time 30 -o /dev/null "$url" || failed=$((failed + 1))
done
echo "[cache] $total pages requested, $failed failed"
