# Only a project publication combines source and release payloads.
location = /myServer/projects {
    client_max_body_size 42m;
    proxy_pass http://enx_node/projects;
}
location /myServer/projects/ {
    client_max_body_size 42m;
    proxy_pass http://enx_node/projects/;
}
location /myServer/ {
    client_max_body_size 20m;
    proxy_pass http://enx_node/;
}
location /api/chat/v1/ {
    client_max_body_size 8k;
    proxy_pass http://enx_python;
}
location /api/ {
    client_max_body_size 1m;
    proxy_pass http://enx_python;
}
