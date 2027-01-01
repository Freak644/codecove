import hashlib
import hmac
import ipaddress
import json
import logging
from collections import Counter
from time import monotonic
import math
import os
import re
from pathlib import Path
from urllib.parse import unquote, urlsplit

from fastapi import HTTPException
from redis.asyncio import Redis
from redis.asyncio.retry import Retry
from redis.backoff import NoBackoff
from redis.exceptions import ConnectionError, RedisError

SHARED = Path(__file__).resolve().parents[3] / "shared"
UNAVAILABLE = "Authentication service is temporarily unavailable."


_counts = Counter()
_last_report = monotonic()


def count(event):
    global _last_report
    _counts[event] += 1
    if monotonic() - _last_report >= 60:
        _last_report = monotonic()
        logging.getLogger(__name__).info(json.dumps({"event": "chat_abuse_metrics", "totals": _counts}))


def digest(secret, scope, value):
    return hmac.new(secret, f"{scope}:{value}".encode(), hashlib.sha256).hexdigest()


def normalized(value):
    if "%" in value:
        raise ValueError("Scoped proxy address")
    ip = ipaddress.ip_address(value)
    return str(getattr(ip, "ipv4_mapped", None) or ip)


def client_ip(connection):
    peer = normalized(connection.client.host)
    forwarded = connection.headers.getlist("x-forwarded-for")
    if peer in connection.app.state.proxies and len(forwarded) == 1:
        return normalized(forwarded[0])
    if os.getenv("NODE_ENV") == "production":
        raise HTTPException(400, "Invalid client address")
    return peer


def quota(policy, override):
    if not isinstance(override, dict) or override.keys() - policy.keys():
        raise ValueError("Unknown quota field")
    policy.update(override)
    if (any(type(v) not in (int, float) or not math.isfinite(v) or not 0 < v <= 100000
            for v in policy.values()) or type(policy["capacity"]) is not int or
            type(policy["cost"]) is not int or policy["cost"] > policy["capacity"] or
            policy["capacity"] > 60 * policy["refillPerMinute"]):
        raise ValueError("Invalid quota")


def configure(app):
    secret = os.environ["RATE_LIMIT_SECRET"]
    password = unquote(urlsplit(os.environ["AUTH_REDIS_URL"]).password or "")
    if (password.lower() == secret.lower() or not re.fullmatch(r"[a-fA-F0-9]{64}", secret) or len(set(secret.lower())) < 8 or
            secret.lower() in {os.getenv(name, "").lower() for name in
                               ("jwt_sec", "encryption_key", "SESSION_SECRET", "redis_sec")}):
        raise ValueError("Invalid dedicated rate-limit key")
    app.state.limit_secret = bytes.fromhex(secret)
    app.state.proxies = {normalized(ip.strip()) for ip in os.getenv("TRUSTED_PROXY_IPS", "").split(",") if ip.strip()}
    if os.getenv("NODE_ENV") == "production" and not app.state.proxies:
        raise ValueError("Missing trusted proxy")
    marker = "enx:control:ready:" + digest(app.state.limit_secret, "control", "blocks")

    async def check_recovery(connection):
        # Check once per physical connection, including automatic reconnects.
        await connection.on_connect_check_health(check_health=True)
        await connection.send_command("INFO", "server")
        info = await connection.read_response()
        run = re.search(r"^run_id:([a-f0-9]+)", info, re.M)
        await connection.send_command("GET", marker)
        ready = await connection.read_response()
        if not run or ready != run.group(1):
            raise ConnectionError("Waiting for account block recovery")

    client = Redis.from_url(os.environ["AUTH_REDIS_URL"], decode_responses=True,
                            max_connections=50, socket_timeout=2, socket_connect_timeout=2,
                            retry=Retry(NoBackoff(), 0), redis_connect_func=check_recovery)
    app.state.limit_script = client.register_script((SHARED / "decision.lua").read_text())
    app.state.network = json.loads((SHARED / "network.json").read_text())
    app.state.chat = json.loads((SHARED / "chat.json").read_text())
    overrides = json.loads(os.getenv("RATE_LIMIT_OVERRIDES", "{}"))
    if not isinstance(overrides, dict) or overrides.keys() - {"ip", "authenticated"}:
        raise ValueError("Invalid rate limit overrides")
    for name, policy in app.state.network.items():
        quota(policy, overrides.get("ip", {}).get(name, {}))
    for name, scopes in app.state.chat.items():
        changes = overrides.get("authenticated", {}).get(name, {})
        if not isinstance(changes, dict) or changes.keys() - scopes.keys():
            raise ValueError("Unknown chat quota")
        for scope, policy in scopes.items():
            quota(policy, changes.get(scope, {}))
    return client


def restricted(ms, blocked=False):
    count("blocked" if blocked else "limited")
    retry = max(1, (ms + 999) // 1000)
    return HTTPException(429, {
        "success": False,
        "code": "ACCOUNT_TEMPORARILY_BLOCKED" if blocked else "RATE_LIMIT_EXCEEDED",
        "message": ("Your account is temporarily restricted due to repeated excessive requests."
                    if blocked else "Too many requests. Please try again later."),
        "retryAfter": retry,
    }, headers={"Retry-After": str(retry)})


async def network(connection, policy="network"):
    state = connection.app.state
    try:
        identity = digest(state.limit_secret, "ip", client_ip(connection))
        key = f"enx:rl:ip:{identity}:{policy}"
        count("evaluations")
        result = await state.limit_script(keys=[key], args=["ip", json.dumps([
            {**state.network[policy], "scope": "ip"}]), "{}"])
        if result[0] != "allowed":
            count("throttled_" + policy)
            raise restricted(result[1])
        count("allowed")
    except (RedisError, ValueError):
        count("infrastructure_failures")
        raise HTTPException(503, UNAVAILABLE) from None


async def verify_account(app, identity):
    state = app.state
    account = digest(state.limit_secret, "user", identity.user_id)
    try:
        async with state.auth_redis.pipeline(transaction=False) as pipe:
            pipe.hmget(f"auth:session:{identity.session_id}", "user_id", "session_id", "device_id", "expires_at")
            pipe.pttl(f"enx:abuse:{{{account}}}:block")
            pipe.exists("policy:ban:" + identity.user_id, "policy:maintenance")
            session, ttl, denied = await pipe.execute()
        if denied:
            raise HTTPException(403, "Account restricted")
        if ttl == -1:
            raise HTTPException(503, UNAVAILABLE)
        if session[:3] != [identity.user_id, identity.session_id, identity.device_id] or not session[3]:
            raise HTTPException(401, "Session revoked")
        if ttl >= 0:
            raise restricted(ttl, blocked=True)
        return int(session[3])
    except (RedisError, ValueError):
        count("infrastructure_failures")
        raise HTTPException(503, UNAVAILABLE) from None


async def chat_request(app, identity, policy):
    """Only after the signed session matches Redis. Never escalates checkAuth."""
    state = app.state
    account = digest(state.limit_secret, "user", identity.user_id)
    session = digest(state.limit_secret, "session", identity.session_id)
    base = f"enx:abuse:{{{account}}}:"
    prefix = f"enx:rl:{{{account}}}:"
    keys = [base + "block", base + "cooldown:" + policy, base + "violations:" + policy,
            base + "pending", prefix + "session:" + session + ":" + policy, prefix + "user:" + policy]
    buckets = [{"scope": k, **state.chat[policy][k]} for k in ("session", "user")]
    try:
        count("evaluations")
        result = await state.limit_script(keys=keys, args=[policy, json.dumps(buckets), "{}"])
    except RedisError:
        count("infrastructure_failures")
        raise HTTPException(503, UNAVAILABLE) from None
    if result[0] != "allowed":
        if result[0] == "limited":
            count("throttled_" + result[2])
        raise restricted(result[1], blocked=result[0] == "blocked")
    count("allowed")
