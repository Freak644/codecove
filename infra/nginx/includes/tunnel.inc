# Enable only on a dedicated host where cloudflared is the sole trusted local ingress.
include /etc/nginx/enx/cloudflare.inc;
set_real_ip_from 127.0.0.1;
