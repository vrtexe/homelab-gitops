#!/bin/sh
# Shows this page on http://localhost:3000 with live data, without changing the cluster. Ctrl+C ends it.
# Needs docker and a KUBECONFIG for the home cluster.
set -eu
cd "$(dirname "$0")"
trap 'kill $(jobs -p) 2>/dev/null' EXIT
trap 'exit 0' INT TERM
kubectl -n monitoring port-forward svc/gatus 13080:80 >/dev/null &
kubectl -n observability port-forward svc/victoria-metrics 13428:8428 >/dev/null &
sleep 3
echo "Open http://localhost:3000"
docker run --rm --name start-page-preview --network host --user 101 --read-only --cap-drop ALL --memory 64m --tmpfs /tmp:uid=101 \
  -e LISTEN=127.0.0.1:3000 -e GATUS=127.0.0.1:13080 -e METRICS=127.0.0.1:13428 \
  -e NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1 -e NGINX_ENVSUBST_OUTPUT_DIR=/tmp -e NGINX_ENTRYPOINT_QUIET_LOGS=1 \
  -v "$PWD/static:/srv/static:ro,z" -v "$PWD/icons:/srv/icons:ro,z" -v "$PWD/nginx:/etc/nginx/templates:ro,z" \
  "$(sed -n 's/^ *image: //p' templates/start-page.yaml)" nginx -c /tmp/nginx.conf -g 'daemon off;'
