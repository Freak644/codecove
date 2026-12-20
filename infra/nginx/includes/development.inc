# Keep Vite out of the API proxy chain. Both API servers see Nginx on loopback.
include /etc/nginx/enx/api.inc;
location / {
    proxy_pass http://127.0.0.1:3221;
}
