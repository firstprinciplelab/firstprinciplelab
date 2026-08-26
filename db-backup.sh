mkdir -p backups

mongodump \
  --host 127.0.0.1 \
  --port 27017 \
  --db rawnode \
  --archive=backups/rawnode-$(date +%Y%m%d-%H%M%S).archive.gz \
  --gzip