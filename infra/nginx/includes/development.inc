# Development does not interpret any forwarding headers from the client.
location / {
    proxy_pass http://host.docker.internal:3221;
}
