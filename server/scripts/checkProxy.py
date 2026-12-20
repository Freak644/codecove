"""Validate the composed nginx templates in a disposable, network-isolated container."""
import json
import os
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
NGINX = ROOT / "infra/nginx"
config = NGINX / "conf.d/default.conf"
includes = NGINX / "includes"


def check(production, observe, origin):
    args = ["docker", "compose", "--env-file", "/dev/null", "-f", "compose.yaml"]
    if production:
        args.extend(["-f", "compose.production.yaml"])
    env = {**os.environ, "REDIS_PASSWORD": "unused", "MONGO_ROOT_USERNAME": "unused",
           "MONGO_ROOT_PASSWORD": "unused", "ENX_DEV_ORIGIN": origin,
           "ENX_ORIGIN": origin, "ENX_OBSERVE": observe}
    services = json.loads(subprocess.check_output(args + ["config", "--format", "json"], cwd=ROOT, env=env))["services"]
    service = services["nginx"]
    variables = service["environment"]
    assert not service.get("ports") and service["network_mode"] == "host"
    assert variables["ENX_LISTEN"].startswith("127.0.0.1:")
    assert variables["ENX_ORIGIN"] == origin
    mounts = {volume["target"] for volume in service["volumes"]}
    assert {"/etc/nginx/templates/default.conf.template", "/etc/nginx/enx"} <= mounts
    docker = ["docker", "run", "--rm", "--network", "none", "--pull=never",
              "--add-host", "host.docker.internal:127.0.0.1",
              "-v", f"{config}:/etc/nginx/templates/default.conf.template:ro",
              "-v", f"{includes}:/etc/nginx/enx:ro"]
    for key, value in variables.items():
        docker.extend(["-e", f"{key}={value}"])
    docker.append(service["image"])
    subprocess.run(docker + ["nginx", "-t"], check=True, stdout=subprocess.DEVNULL, timeout=20)
    print("nginx -t passed", variables["ENX_MODE"], origin, observe, flush=True)
    with tempfile.TemporaryDirectory() as folder:
        stub = Path(folder, "fixture.conf")
        stub.write_text("server { listen 127.0.0.1:" + str(variables["ENX_NODE_PORT"]) +
                        "; location / { return 200 '$http_x_forwarded_for'; } }")
        docker[-1:-1] = ["-v", f"{stub}:/etc/nginx/conf.d/fixture.conf:ro"]
        if not production or origin == "tunnel":
            script = r"""
            set -eu
            /docker-entrypoint.d/20-envsubst-on-templates.sh
            nginx
            url="http://$ENX_LISTEN/myServer/auth/login"
            for ip in 192.0.2.25 2001:db8::25; do
                expected=127.0.0.1
                if [ "$ENX_ORIGIN" = tunnel ]; then expected="$ip"; fi
                result=$(wget -qO- --header="CF-Connecting-IP: $ip" \
                    --header="X-Forwarded-For: 198.51.100.9, 192.0.2.3" \
                    --header="X-Real-IP: 198.51.100.9" "$url")
                test "$result" = "$expected"
            done
            test "$(wget -qO- --header='X-Forwarded-For: 192.0.2.5' "$url")" = "127.0.0.1"
            nginx -s quit
            """
            subprocess.run(docker + ["sh", "-c", script], check=True, timeout=20)
            print("IPv4, IPv6 and spoofed forwarding headers passed", origin, flush=True)
            return
        if observe == "off":
            shared = r"""
            set -eu
            /docker-entrypoint.d/20-envsubst-on-templates.sh
            nginx
            for i in $(seq 1 500); do
                wget -qO /dev/null "http://$ENX_LISTEN/myServer/auth/checkAuth"
                sleep 0.025
            done
            nginx -s quit
            echo "Nginx shared IP passed 500/500"
            """
            subprocess.run(docker + ["sh", "-c", shared], check=True, timeout=60)
        docker[-1:-1] = ["-e", "ENX_VERIFY_RATE=1r/s", "-e", "ENX_VERIFY_BURST=1"]
        # Run the normal envsubst hook manually because the command is a shell.
        script = r"""
        set -eu
        /docker-entrypoint.d/20-envsubst-on-templates.sh
        nginx
        url="http://$ENX_LISTEN"
        wget -qO- "$url/health" | grep -q OK
        test "$(wget -qO- --header='CF-Connecting-IP: 192.0.2.12' --header='X-Forwarded-For: 192.0.2.12' --header='X-Real-IP: 192.0.2.12' "$url/myServer/auth/checkAuth")" = "127.0.0.1"
        wget -qO- "$url/myServer/auth/checkAuth" >/dev/null
        { printf 'GET /myServer/auth/checkAuth HTTP/1.0\r\nHost: localhost\r\n\r\n'; sleep 0.15; } | nc -w 2 127.0.0.1 "${ENX_LISTEN##*:}" > /tmp/response
        if [ "$ENX_OBSERVE" = off ]; then
            grep -q '429' /tmp/response
            grep -qi 'Retry-After: 1' /tmp/response
            grep -q 'RATE_LIMIT_EXCEEDED' /tmp/response
        else
            grep -q '200 OK' /tmp/response
        fi
        { printf 'OPTIONS /myServer/auth/checkAuth HTTP/1.0\r\nHost: localhost\r\n\r\n'; sleep 0.15; } | nc -w 2 127.0.0.1 "${ENX_LISTEN##*:}" | tee /tmp/opts | grep -q '200 OK' || { cat /tmp/opts; exit 1; }
        wget -qO- "$url/health" | grep -q OK
        wget -qO- "$url/" >/dev/null
        nginx -s quit
        """
        subprocess.run(docker + ["sh", "-c", script], check=True, timeout=20)


if __name__ == "__main__":
    check(False, "off", "direct")
    check(False, "off", "tunnel")
    check(True, "off", "tunnel")
    check(True, "off", "cloudflare")
    check(True, "on", "cloudflare")
