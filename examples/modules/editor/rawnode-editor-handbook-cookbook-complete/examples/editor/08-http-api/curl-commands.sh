#!/usr/bin/env sh
set -eu
BASE_URL="${BASE_URL:-http://127.0.0.1:3000/api/editor}"
DOCUMENT_ID="${DOCUMENT_ID:-guide-http}"

curl -i -X POST "$BASE_URL" -H 'content-type: application/json' --data '{"document":{"id":"guide-http","title":"HTTP guide","blocks":[{"id":"p","type":"paragraph","children":[{"text":"Created over HTTP"}]}]}}'
curl -i "$BASE_URL/$DOCUMENT_ID"
curl -i -X POST "$BASE_URL/$DOCUMENT_ID/ops" -H 'content-type: application/json' -H 'if-match: "version-0"' --data '{"operation":{"id":"http-op-1","type":"set_title","title":"Updated over HTTP"}}'
curl -i "$BASE_URL/$DOCUMENT_ID/render"
curl -i "$BASE_URL/$DOCUMENT_ID/history?limit=20"
curl -i "$BASE_URL/$DOCUMENT_ID/revisions?limit=20"
curl -i -X DELETE "$BASE_URL/$DOCUMENT_ID"
