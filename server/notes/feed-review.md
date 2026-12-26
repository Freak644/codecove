# Feed performance and API review

> Historical results before distributed enforcement. See [current rate limits, proxy settings and measurements](../../docs/rate-limiting.md) for the replacement checkAuth policy, avatar limit, tests and deployment steps.

See the [API security report](security-report.md) for security findings, evidence and deployment checks.

## Measured on local MySQL 8.4.13

With 10,000 synthetic users and 20,000 posts, the original first page joined viewer state for 18,639 eligible rows and sorted them before returning 11. MySQL's updated execution plan scanned 12 serial index entries to find those 11 rows. The service returns ten and uses the last row for pagination. The actual number scanned depends on publication and account status.

The timings below include the database calls and row processing. Each case ran 100 times after warm-up with four concurrent reads on the same fixture.

| Read | Original p95 | Updated p95 |
| --- | ---: | ---: |
| First page | 558.74 ms | 2.87 ms |
| Cursor page | 487.16 ms | 3.36 ms |
| One post | 1.78 ms | 1.09 ms |

The updated queries also ran against one million synthetic accounts and 100,000 posts with eight concurrent reads. Each case ran 500 times. The fixture uses short text, one longer article every ten posts, no media bytes, generated tags and viewer actions. These measurements exclude Redis, HTTP and frontend rendering.

| Read | p50 | p95 | p99 | Reads per second |
| --- | ---: | ---: | ---: | ---: |
| First page | 2.61 ms | 5.31 ms | 11.89 ms | 2,739 |
| Cursor page | 4.29 ms | 6.86 ms | 8.22 ms | 1,773 |
| One post | 1.18 ms | 1.62 ms | 1.96 ms | 6,683 |

Repeat the larger MySQL test from the server directory with a local development MySQL account that can create and drop a test database. The script uses the existing environment configuration, creates a random schema from init.sql and drops that schema in its cleanup block. The default fixture is smaller.

```sh
node scripts/benchmarkFeed.js --users=1000000 --posts=100000 --concurrency=8 --requests=500
```

## Authenticated HTTP checks

The renewal run used 1,000,000 synthetic accounts, 100,000 posts, 121 synthetic sessions and up to 16 concurrent HTTP requests. One local Express process handled real cookie checks, Redis session lookup, rate limiting and MySQL. Email jobs and socket delivery were stubbed. The first 96 renewals used distinct refresh cookies with no access cookie. The reads used the new access cookies across 95 accounts after one user logged out. Each read case had 10 warm-up requests.

| Operation | Samples | p50 | p95 | p99 | Reads per second |
| --- | ---: | ---: | ---: | ---: | ---: |
| Session renewal | 96 | 23.38 ms | 70.55 ms | 75.97 ms | — |
| First page | 500 | 15.14 ms | 23.45 ms | 27.04 ms | 987 |
| Cursor page | 500 | 15.00 ms | 23.51 ms | 26.41 ms | 1,012 |
| One post | 500 | 8.37 ms | 18.11 ms | 22.60 ms | 1,697 |

The renewal sample includes cold requests. Its p99 is the slowest of 96 calls. These short runs measure one machine with per-request console output suppressed. Latencies exclude public networking, TLS and production proxy overhead. The [security report](security-report.md#session-renewal) records the separate race, replay and outage checks.

Run from the server directory with local MySQL and a local Docker engine that already has `redis:7.4-alpine`. The [test harness](../scripts/sessionChecks.js) uses a disposable loopback Redis container and the benchmark's temporary MySQL schema.

```sh
node scripts/benchmarkFeed.js --sessions --users=1000000 --posts=100000 --concurrency=16 --requests=500
```

The browser-session middleware runs on the email, user and auth routers. Feed requests still require a current Redis session and use the Redis read limiter. Results include per-viewer actions and carry private, no-store cache instructions. No shared post-response cache was introduced.

## Deployment and remaining work

- Deploy the matching client and API together. Logout and sending merge email now use POST at the same paths. Set FRONTEND_URLS to exact allowed browser origins. Production session cookies require HTTPS and a trusted proxy forwarding the correct protocol. SESSION_SECRET can supply a separate session signing key. Changing the signing key invalidates existing browser state for registration, OAuth and recovery.
- No schema migration is needed for this change. The feed uses the existing unique post_sr index by name. Check that index on older installations. MySQL access plans can change with distributions, particularly long runs of inactive authors or drafts.
- The client renews 15-minute access cookies through POST /auth/refresh up to the original 24-hour deadline. Verify browser cookies, WebSocket reconnects and shared rate limits through the deployed proxy.
- Username search still computes SOUNDEX across possible matches, and project language statistics read file manifests. Measure these independently at production cardinality. View and save writes can contend on a popular post. Friend suggestions now sample contiguous UUID ranges, so neighboring accounts can appear together.
- One million account rows do not establish a concurrent-user target. For staging, model peak active users, requests per active user, read/write mix, new posts and hot posts. Exercise the real proxy, multiple Node processes, workers, media, Redis recovery and MySQL under sustained load. Watch p95 and p99, 429/503 rates, event-loop lag, queue wait time, lock waits and memory. Budget connections across every replica and worker. The local MySQL server reported 151 maximum connections and the development pool was configured for ten per process.
