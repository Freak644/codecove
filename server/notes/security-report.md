# EchoNexy Node API security report

> Historical results before distributed enforcement. See [current rate limits, proxy settings and measurements](../../docs/rate-limiting.md) for the replacement checkAuth policy, avatar limit, tests and deployment steps.

**18 December 2026** · Local code review and defensive testing · [Performance measurements](feed-review.md) · [Rate limit test](rate-limit-report.md)

## Decision

**Session renewal passed local security and browser checks.** The authenticated HTTP test used one million synthetic accounts, 100,000 posts and up to 16 concurrent requests on one Node process. Production concurrency, proxy behavior and recovery across replicas remain unverified.

The review focused on `GetPostForFeed` at `GET /readPost/getPost` and `getPost` at both `GET /readPost/getCrntPost` and `GET /readPost/getImage`. It also covered shared request middleware, session checks, selected write paths and the API contract tests. Paths below are relative to the Express app.

## Open items

Priority describes the order of verification. These are not confirmed breaches or formal severity scores.

| Priority | Finding and impact | What would close it |
| --- | --- | --- |
| 1 | **Shared networks can hit the session check limit.** In the [single-server test](rate-limit-report.md), 12 of 72 signed-in accounts behind one IP received 429. | Verify how many clients share an IP at the proxy. Evaluate separate allowances for verified sessions and anonymous checks. |
| 2 | **Avatar requests lack an Express limiter.** Cache misses can require image processing. | Verify edge caching and request budgets for avatar traffic before the next launch. |
| 1 | **Production proxy and cookie settings were not exercised.** Express trusts one proxy hop. The app depends on the actual forwarding chain for client IP rate limits and HTTPS detection. Browser-session signing falls back to the Redis secret if `SESSION_SECRET` is unset. | Verify the deployed path reports the expected client IP and HTTPS scheme. Check exact `FRONTEND_URLS`, use a dedicated signing secret, and verify production cookie flags across registration, recovery and OAuth. Plan for existing browser sessions to expire if the signing key changes. |
| 2 | **Overload and recovery coverage is partial.** Redis disconnection denied access in the local test. A slow but connected Redis service, rate-limit exhaustion across replicas and sustained MySQL pool pressure remain unmeasured. | In staging, verify 429 responses at the configured limit across replicas, bounded queues during dependency slowdown, service recovery and continued rejection of revoked sessions. Include mixed reads, writes and popular posts. |

## Session renewal

The [auth router](../nodeServer/Controllers/src/Routes/auth.Route.js) now accepts `POST /auth/refresh`. The browser calls `/myServer/auth/refresh` with its HttpOnly cookie. [Renewal](../nodeServer/API/Login/activeSession.js) requires a current Redis session, an active account, an unrevoked SQL session, a matching device and a valid refresh secret. A MySQL row lock serializes rotation. Only the hash of the new secret is stored. Rotation preserves the original 24-hour deadline and caps each access cookie at 15 minutes. Both cookies use Secure, HttpOnly and SameSite=Strict.

The [client](../../client/src/lib/session.js) checks 60–89 seconds before expiry, shares a pending check, and uses [Web Locks](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API) across tabs when available. The [React hook](../../client/src/hooks/useAuthCheck.js) checks again after sleep or a network interruption. Fetch and Axios retry once only for the same viewer when the [authentication middleware](../nodeServer/API/Login/tokenChecker.js) identifies a rejection before the controller ran.

| Check | Observed result |
| --- | --- |
| Eight simultaneous renewals with one cookie | One 200 and seven 401 responses. Reusing the original cookie returned 401. Rejections sent no cookies. The winner could load its own account. |
| Logout after rotation | Both feed access and renewal returned 401. |
| Password reset, revoked session, expired deadline, disabled account and missing Redis key | Each blocked renewal. The reset and deadline cases used the route test fixture. |
| Quota and availability | Attempt 121 in one minute returned 429. With Redis disconnected both renewal and a protected read returned 503. |
| Two headless Chrome tabs on loopback | With access missing, the tabs renewed once and both read the feed. A second run with 80 seconds remaining on a synthetic access token also renewed once. Neither cookie was visible to page JavaScript. These runs used the session module and Express API directly. |
| Request validation | Cross-site requests returned 403. GET returned 404. Unexpected query or body fields returned 400. |

**Operational limits.** A lost response after the hash commits can require a new sign-in. An older refresh cookie cannot recover the new secret. Reuse rejects the old credential and leaves the winner active, so a legitimate tab race cannot log out the winner. Rotation alone does not identify which holder used a copied cookie first. Account disablement blocks renewal. Immediate revocation of existing access also requires removing the Redis session. Check the 60 status checks and 120 renewals per IP per minute against expected shared network traffic.

Deploy the matching server and client together. The existing `session_credentials` table supports this change. No migration is required. For deployment, compare [app settings](../nodeServer/Controllers/src/myApp.js) and [session settings](../nodeServer/Controllers/src/config/session.js) with the Express guidance on [proxy trust](https://expressjs.com/en/guide/behind-proxies.html) and [secure cookies](https://expressjs.com/en/resources/middleware/session/).

## Fixes and checks

| Area | Change or existing control | Evidence |
| --- | --- | --- |
| Viewer data | The feed returned a star count that the author had hidden. Feed and detail now suppress disabled like and dislike totals. Personalized responses use `private, no-store`. | Two viewers read the same post. The tests checked separate likes, follows, saves, reports, watches and pending reaction counts. Both detail aliases and the feed returned null for hidden totals. |
| Eligibility and pagination | The feed checks publication and author status before applying the page limit. IDs, cursor ranges and page sizes are validated. | Tests covered drafts, inactive authors, duplicate parameters and cursors above JavaScript's safe integer range. Malformed requests were rejected before SQL. |
| Resource use | The original first-page query evaluated viewer state for 18,639 eligible rows on a 20,000-post fixture. The revised query read 12 index entries to select 11 posts, then loaded viewer data and tags in the same statement. | MySQL execution plans and a one-query regression assertion. The read queries request a two-second MySQL execution limit. This is not an end-to-end deadline. |
| Authentication and availability | Protected reads verify the signed cookie and current Redis session. Browser-session middleware no longer runs on the feed. Redis queues are bounded and offline replay is disabled. | Local HTTP checks returned 401 after removing the test session and 503 after disconnecting Redis. Simulated SQL timeout and pool saturation returned 503 with a retry hint. The reaction worker restart test passed separately. |
| State-changing requests | Logout and sending merge email now require POST. Browser writes carrying an untrusted cross-site origin are rejected. **Deploy client and server together.** | GET returned 404 for both old actions. Cross-site test requests returned 403. Successful logout marked the session revoked and a subsequent feed request returned 401. |
| Ownership and input validation | Existing controls restrict project changes, post edits, deletion and solution approval. Route middleware checks request shape. | Contract tests exercised wrong-owner operations, invalid JSON, oversized bodies, unsupported multipart inputs and project rollback. |

Source links cover [feed SQL](../nodeServer/API/usersPOSTAPIs/readThings/getPostFeed/queries.js), [input validation](../nodeServer/API/usersPOSTAPIs/readThings/getPostFeed/index.js), [Redis configuration](../nodeServer/Controllers/src/config/redis.js), [rate limits](../nodeServer/Controllers/rateLimits.js) and [error handling](../nodeServer/Controllers/src/middleware/requestBody.js).

## Test evidence and limits

- **24 focused tests passed on recheck** across [API routes](../test/apiRoutes.test.js) and [access tokens](../test/accessTokens.test.js). The route suite uses SQLite fixtures and stubs for Redis, rate limits, queues and sockets. Its route inventory checks coverage, not every possible authorization decision.
- **48 server tests passed with zero skips** in the full local run using disposable Redis for the restart test. The client suite passed 25 tests, including [eight session tests](../../client/test/session.test.js), and the production build succeeded. These are regression totals, not counts of vulnerabilities.
- **[HTTP integration run](feed-review.md#authenticated-http-checks)** used real Express middleware, MySQL, Redis and 121 synthetic sessions. It used loopback networking and stubbed email jobs and socket delivery. The production proxy, live OAuth providers and production infrastructure were outside the test.

Run the focused checks from the server directory.

```sh
node --test --test-isolation=none test/apiRoutes.test.js test/accessTokens.test.js
```

Run the full suite with a local `redis-server` executable available on the test process's PATH. Otherwise the restart test skips.

```sh
node --test --test-isolation=none test/*.test.js
```

This review did not include a dependency advisory audit, a production penetration test, or an exhaustive review of every service. A passing test establishes the behavior of the exercised case only.
