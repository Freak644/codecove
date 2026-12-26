[![License: GNU AGPL v3](https://img.shields.io/badge/License-GNU%20AGPL%20v3-blue.svg)](https://www.gnu.org/licenses/agpl-3.0)
[![XERJ Corpus Hub contributor](https://hub.xerj.org/contributors/Freak644/badge.svg)](https://hub.xerj.org/contributors/Freak644)

![React](https://img.shields.io/badge/React-20232A?logo=react)
![Node.js](https://img.shields.io/badge/Node.js-20232A?logo=nodedotjs)
![FastAPI](https://img.shields.io/badge/FastAPI-20232A?logo=fastapi)
![Redis](https://img.shields.io/badge/Redis-20232A?logo=redis)



# EchoNexy (CodeCove)

**A developer-first social platform built by developers, for developers.**

Share projects, technical articles, code snippets and development moments, discover other developers, discuss ideas and connect under a pseudonymous public identity.

> Active development · Production deployment in preparation · Architecture designed with a long-term target of one million users (not a measured capacity).

## Live demo

Coming soon.

## Features

- Developer profiles, follows and community interactions.
- Project sharing, ZIP uploads, articles, mini blogs, bugs, work-in-progress updates and developer memes.
- Image posts, tags, discovery filters, comments, replies, likes and pinned comments.
- Notifications and content moderation, including reporting and severity-based blocked-word checks.
- Password authentication and Google/GitHub OAuth.
- In development or planned: private messaging, shared JWT authentication, WebSocket messaging, end-to-end encryption, disappearing messages, TOTP two-factor authentication and technology news.

## System architecture

The following diagram describes the intended production topology, including components still under development. GitHub renders the Mermaid diagram directly; its source can also be imported into diagrams.net.

```mermaid
flowchart TD
    U[Developer / Browser] <-->|HTTPS| CF[Cloudflare CDN / WAF]
    CF <--> NG[Nginx reverse proxy]
    NG --> FE[React + Vite static frontend]
    NG <-->|REST API| API[Node.js / Express 5]
    NG <-->|Chat API / planned WebSocket| CHAT[Python / FastAPI]
    API <--> SQL[(MySQL)]
    API <--> REDIS[(Redis)]
    CHAT <--> REDIS
    CHAT <--> MONGO[(MongoDB)]
    API <--> OAUTH[Google / GitHub OAuth]
    API <--> MEDIA[Cloudinary]
    API --> QUEUE[BullMQ job queue]
    QUEUE <--> REDIS
    QUEUE --> WORKER[Background workers]
    classDef edge fill:#302619,stroke:#f59e0b,color:#fff
    classDef app fill:#10291e,stroke:#22c55e,color:#fff
    classDef data fill:#14243b,stroke:#3b82f6,color:#fff
    classDef cache fill:#30191e,stroke:#ef4444,color:#fff
    classDef external fill:#211c38,stroke:#818cf8,color:#fff
    class CF,NG edge
    class FE,API,CHAT app
    class SQL,MONGO data
    class REDIS cache
    class OAUTH,MEDIA,QUEUE,WORKER external
```

Cloudflare provides the public edge, Nginx routes requests, Express handles the social platform and authentication, and FastAPI handles chat. MySQL stores relational social data; MongoDB is intended for messages. Redis supports sessions, rate limiting and job queues. Cloudinary handles media.

## Authentication architecture

Planned shared authentication flow; TOTP verification belongs to the Node.js authentication service rather than being duplicated in Python.

```mermaid
flowchart TD
    A[React client] --> B[Express authentication service]
    B --> C[Password / Google / GitHub]
    C --> D[Planned TOTP 2FA when enabled]
    D --> E[(Redis verified session)]
    D --> F[Issue chat JWT]
    F --> A
    A -->|Chat JWT| G[FastAPI chat service]
    G --> H[Validate JWT and session]
    H --> E
    H --> I[Authorized chat request]
    B -->|Logout / revoke| E
```

## Technology stack and engineering skills

The stack below reflects the documented project and development plans, rather than a fresh dependency audit.

| Area | Technologies | Applied skills |
|---|---|---|
| Frontend | JavaScript, React, Vite, Tailwind CSS | Component architecture, responsive UI, state management, API integration |
| Rich content | Lexical, PrismJS, emoji-picker-react, JSZip | Rich-text editing, syntax highlighting, emoji selection, archive handling |
| UI and visualization | Framer Motion, Masonic, Chart.js, Lucide React | Animation, virtualized masonry layouts, charts, iconography |
| HTTP client | Axios | API requests and error handling |
| Backend | Node.js, Express 5 | REST API design, middleware, validation, modular services |
| Chat backend | Python, FastAPI, Uvicorn | Async APIs, microservice design, planned real-time communication |
| Relational database | MySQL, SQL | Schema design, joins, indexes, migrations, relational integrity |
| Document database | MongoDB | Message persistence and document modeling |
| Cache and sessions | Redis, ioredis, express-session, connect-redis | Session management, rate limiting, shared authentication state |
| Background processing | BullMQ | Redis-backed queues and asynchronous jobs |
| Authentication | bcrypt, Arctic, OAuth 2.0, JWT (chat integration) | Password hashing, identity integration, token validation and revocation |
| Planned 2FA | otplib, qrcode | TOTP enrollment and verification |
| Bot protection | Cloudflare Turnstile, @marsidev/react-turnstile | Challenge integration and abuse prevention |
| Media | Cloudinary | Media uploads, storage and delivery |
| Infrastructure | Docker, Nginx, Cloudflare, Ubuntu Server | Containerization, reverse proxying, CDN caching, WAF, deployment practice |
| Development | Git, GitHub, npm, pip, Python venv, dotenv, nodemon | Version control, dependency management, isolated environments, configuration |

## Security and scalability

- Password hashing, OAuth and Redis-backed session management.
- Shared session revocation and chat JWT validation are part of the authentication design.
- Account-aware rate limiting and abuse tracking are intended to reduce shared-IP lockouts.
- Cloudflare edge protection, static asset caching and Nginx request routing form the production deployment plan.
- Background jobs and database indexing reduce unnecessary synchronous work.
- Planned TOTP 2FA, recovery mechanisms and end-to-end encrypted messaging require implementation and security testing before production claims can be made.

## Project structure

Representative layout based on the existing README and current development context; verify paths against your checkout.

```text
client/                       # React + Vite frontend
├── index.html
├── vite.config.js
└── src/
server/                       # Express backend
└── nodeServer/mySQL/
    ├── init.sql              # Current schema
    ├── migrate.js            # Fresh database setup
    ├── update.sql            # Repeatable upgrades
    └── updateMigrate.js      # Existing database migration
pythonServer/                 # FastAPI chat service
infra/                        # Infrastructure configuration
package.json                  # Root scripts
README.md
```

## Database setup

From the repository root, run the appropriate migration:

```bash
# Fresh database
npm run migrate

# Existing database
npm run migrate:update
```

Both use `mySQL_DB` from the server environment. Fresh setup stops if the database already exists. Alternatively, run the SQL directly with the appropriate MySQL credentials:

```bash
mysql < server/nodeServer/mySQL/init.sql
mysql echonexy_db < server/nodeServer/mySQL/update.sql
```

Keep final table definitions in `init.sql` and corresponding repeatable upgrades in `update.sql` for every schema change.

## Environment variables

Configure the environment files required by each service. The following are documented examples, not a complete environment contract:

```dotenv
mySQL_host=localhost
mySQL_user=YOUR_SQL_USERNAME
mySQL_password=YOUR_SQL_PASSWORD
mySQL_limit=10
mySQL_DB=YOUR_DATABASE_NAME
mail_user=YOUR_EMAIL
mail_pass=YOUR_MAIL_APP_PASSWORD
```

Configure Redis, MongoDB, session and JWT secrets, OAuth credentials and Cloudinary credentials according to the respective service configuration. Never commit real secrets or expose database and Redis ports publicly.

## 🏆 Recognition

CodeCove has been selected for inclusion in the
[XERJ Corpus Hub](https://hub.xerj.org/).

This recognition highlights CodeCove's contribution
to open-source software and engineering practices.

[![XERJ Corpus Hub contributor](https://hub.xerj.org/contributors/Freak644/badge.svg)](https://hub.xerj.org/contributors/Freak644)

[View my contributor profile](https://hub.xerj.org/contributors/Freak644)

## License

Licensed under the [GNU Affero General Public License v3.0](https://www.gnu.org/licenses/agpl-3.0.html).

Contact: loser4113@gmail.com for commercial use or collaboration inquiries.
