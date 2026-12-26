# Single-server rate limit test

> Historical results before distributed enforcement. See [current rate limits, proxy settings and measurements](../../docs/rate-limiting.md) for the replacement checkAuth policy, avatar limit, tests and deployment steps.

18 December 2026 · [Rate limit policies](../nodeServer/Controllers/rateLimits.js) · [HTTP test](../scripts/rateLimitChecks.js)

## Results

All 17 active policies admitted exactly their configured quota under concurrent requests. Across 1,034 boundary checks, the middleware admitted 830 and returned HTTP 429 for the other 204. Each rejected request had the expected JSON error code, zero remaining requests and a positive `Retry-After` within the policy window. The test also checked the policy header and distinct remaining counts on admitted requests.

**Shared IPs affect legitimate users.** In one minute 72 different signed-in accounts checked their sessions from one simulated network. The first 60 checks succeeded and 12 received 429. A separate IP had its full quota. The original IP received a fresh allowance after the 60-second window elapsed. Login and registration also share their IP quotas across users.

**Authenticated feed limits were independent.** When one account consumed all 300 feed reads, another account on the same network could still load its feed. The first account could still read an individual post. Email verification and merge emails shared the intended sending quota.

**Redis recovery worked during a client disconnect.** With the Redis client disconnected, a public session check returned 503 with a two-second retry hint. Reconnecting preserved both exhausted and partially used counters. Redis stayed running throughout the check.

## Quotas tested

| Scope | Example operation | Allowed | Window |
| --- | --- | ---: | ---: |
| IP | Login | 10 | 15 min |
| IP | OAuth start | 20 | 1 min |
| IP | OAuth callback | 30 | 1 min |
| IP | Merge token | 10 | 1 min |
| IP | Verify password | 10 | 5 min |
| IP | Username check | 50 | 10 sec |
| IP | Registration | 5 | 1 hour |
| IP | Send verification email | 5 | 2 min |
| IP | Verify email | 10 | 10 sec |
| IP | Password recovery | 5 | 15 min |
| IP | Public account activity check | 120 | 1 min |
| IP | Password change | 5 | 10 min |
| IP | Session refresh | 120 | 1 min |
| IP | Session check | 60 | 1 min |
| Account and endpoint | Comment write | 60 | 1 min |
| Account and endpoint | Post upload | 10 | 10 min |
| Account and endpoint | Feed read | 300 | 1 min |

## Launch traffic sample

The reported 100,000 visits in 30 minutes average about 56 arrivals per second. The test scheduled 56 visits each second for one minute using 100,000 synthetic accounts, 20,000 posts, one Node process and a maximum of 16 concurrent visits. Each arrival had a distinct simulated client IP. Half the visits reused 120 signed-in sessions and loaded the feed after checking authentication. The other half checked authentication and attempted refresh without cookies, which should return two 401 responses.

All **3,360 visits** completed in 59.99 seconds. Across 6,720 requests there were 1,680 successful status checks, 1,680 successful feed reads and 3,360 expected 401 responses. There were no unexpected errors, 429 responses or skipped arrivals in this distinct-IP sample. Peak concurrent visits reached two. The p99 event loop delay was 11.16 ms.

| Duration per two-request visit | p50 | p95 | p99 |
| --- | ---: | ---: | ---: |
| Combined visit sample | 5.77 ms | 13.36 ms | 15.00 ms |

## Before the next launch

- **Review shared-network behavior.** Consider a separate quota for verified sessions while keeping an IP limit for unauthenticated traffic. Check the actual client IP seen by Express through the deployed proxy before changing thresholds.
- **Check avatar traffic.** Of 69 Express route definitions, only [the avatar route](../nodeServer/Controllers/src/Routes/image.route.js) had no explicit rate limiter. Cache misses can trigger image resizing. Check the deployed cache hit rate and edge limits before choosing an allowance for image-heavy feeds.
- **Measure the peak separately.** Per-client policies do not cap aggregate demand from many distinct visitors. A one-minute sample cannot establish capacity for a 30-minute launch, sudden peaks, or concurrent signups. It excludes frontend assets, password hashing, uploads, mail delivery, TLS, proxy overhead and WebSockets.

## Repeat the test

From the server directory, use a local MySQL account with permission to create and drop the temporary schema, plus a local Docker engine with `redis:7.4-alpine` available.

```sh
node scripts/benchmarkFeed.js --rate-limits --users=100000 --posts=20000 --concurrency=16
```

The runner creates an isolated MySQL schema and disposable Redis container. The Express app listens only on loopback. The test uses the real route middleware and substitutes a 204 response after the limiter for side-effecting handlers and other routes outside the four live handlers. Session status, refresh, feed and post detail run their real controllers. The runner suppresses per-request console logging. No deployment settings or quotas were changed.
