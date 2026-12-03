# TLS certificates

Place `fullchain.pem` and `privkey.pem` here (mounted read-only into the nginx
container at `/etc/nginx/certs`). Do not commit real certificates.

Local development options:

- `mkcert -install && mkcert -cert-file infra/nginx/certs/fullchain.pem -key-file infra/nginx/certs/privkey.pem localhost`
- Let's Encrypt via certbot on the host, then copy/symlink the files here and
  reload nginx (`docker compose exec nginx nginx -s reload`).
