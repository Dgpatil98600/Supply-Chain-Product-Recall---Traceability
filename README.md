# RecallChain

A supplier flags a sunflower seed lot. Which finished bars went to stores, which are still moving, and which have actually been isolated? RecallChain lets a manufacturer and its partners rehearse that decision in a fictional Maharashtra protein-bar network. A different batch of the same product can stay on sale.

![Manufacturer impact preview](frontend/checks/screenshots/review.png)

[Sign in](frontend/checks/screenshots/login.png) · [Live retailer alert](frontend/checks/screenshots/retailer.png) · [Hold progress](frontend/checks/screenshots/progress.png) · [Receipt trace](frontend/checks/screenshots/trace.png) · [Mobile stock](frontend/checks/screenshots/mobile.png)

## Local quick start

Tested on Windows with Node 20.15.1, npm 10.9.2, MongoDB Community 8.0.0 and Chrome. Use a compatible Node release with the built-in env file loader. Put `node`, `npm.cmd` and `mongod` on PATH. Chrome is needed only for the automated browser checks. Commands below use PowerShell and start from the repository directory in **three separate terminals**. On other platforms use `npm` in place of `npm.cmd`.

### 1. Start the dedicated database

```powershell
Set-Location backend
if (!(Test-Path -LiteralPath .env)) { Copy-Item .env.example .env }
npm.cmd ci
node fixtures/verify.cjs
npm.cmd run db
```

Wait for “RecallChain replica set ready”. Keep this terminal running. The helper checks that port 27181 is free, starts a loopback-only `mongod` in `backend/.local/mongo`, initializes `rcLocal` only if needed, and waits for a writable primary. Ctrl+C stops it. The files persist. The helper never connects to the usual standalone service on port 27017.

### 2. Seed once and start the API

```powershell
Set-Location backend
npm.cmd run seed:demo
npm.cmd start
```

**This workspace already has a seeded local demo.** Skip the seed command on subsequent runs. A fresh checkout needs the initial seed. The seed refuses a database with any existing collection and never runs during normal startup. The API requires a seeded database. For automatic API restarts during editing use `npm.cmd run dev`.

### 3. Start the web app

```powershell
Set-Location frontend
if (!(Test-Path -LiteralPath .env)) { Copy-Item .env.example .env }
npm.cmd ci
npm.cmd run dev
```

Open [RecallChain on 127.0.0.1](http://127.0.0.1:5173). Use this exact origin. Vite proxies `/api` and `/socket.io` to the local API on port 4100. For the built version run `npm.cmd run build` then `npm.cmd run preview` with the development server stopped.

Each app owns its own manifest, lockfile, dependencies, scripts and ignored `.env`. There is no root installation. The client uses relative URLs. Only the Vite server needs `API_TARGET` and `WEB_PORT`. `MONGO_URI`, `DB_NAME`, `WEB_ORIGIN`, `PORT` and `DEMO_LOGIN` belong to the backend. If you change the web port, match the exact backend origin, including scheme and host. The scripts call local Node entry points so paths containing an ampersand work on Windows.

**Existing replica set.** Skip `npm.cmd run db` and configure `MONGO_URI` privately in `backend/.env` with a replica-set connection string including the replica set name. Select a dedicated fresh `DB_NAME` explicitly. The database name setting takes precedence over any URI database. The connection needs a writable primary and permissions to create collections and indexes and run transactions. Standalone MongoDB is insufficient. Use a local disposable environment for these demo accounts. Never point the demo at live business data.

### Fresh drills and empty setup

In the second terminal stop the API first. The example below selects another dedicated database for this PowerShell session. Pick a new suffix on each run.

```powershell
$env:DB_NAME = 'recallchain_accounts_round1'
npm.cmd run seed:accounts
npm.cmd start
```

For another copy of the fixture drill select `recallchain_demo_round2` and run `npm.cmd run seed:demo`. Names must start with `recallchain_demo` or `recallchain_accounts` to match the seed command, optionally followed by underscore-separated lowercase letters and digits. To return to the default demo, restart the API in a new terminal. Sign in again after switching databases.

## Demo accounts

Choose the site on the sign-in screen. The local demo password fills automatically. These nine fictional users are public training identities. The local-only convention is `drill-` followed by the site code. Never reuse these passwords. The seed requires `DEMO_LOGIN=true`. Turning off the selector alone does not disable previously seeded accounts.

| Site codes | Role | What to do |
| --- | --- | --- |
| SUP-1 Demo Seed Mill, SUP-2 Demo Oat Mill | Supplier | Register ingredient lots in grams, check receipt and report concerns on your own lots. |
| FAC Demo Bar Works | Manufacturer | Receive ingredients, create batches, dispatch to warehouses, review notices, confirm recalls and monitor holds. |
| W1 West Hub, W2 Harbour Hub | Warehouse | Receive inbound transfers, dispatch to retailers, intercept flagged stock and record holds. |
| S1 Kothrud, S2 Chinchwad, S3 Dadar, S4 Thane | Retailer | Receive, sell by batch, search local receipts, acknowledge alerts and confirm isolated quantities. |

### Two-minute walkthrough

1. **0–30 seconds.** Open FAC in a normal window and S1 in a private window or separate browser profile. Tabs in the same profile share cookies. Check both show **Live**. In Recall center review DEMO-01 for SUN-01. PB-101 and PB-102 contain this lot. PB-103 uses SUN-02, despite sharing CHOCO with PB-101 and oats with both batches.
2. **30–55 seconds.** Explain 1,600 affected bars. The preview reconciles 1,000 on site, 100 in transit and 500 sold. Of those sold, 350 have 93 distinct pseudonymous references and 150 are anonymous. Preview changes no stock. Confirm in the dialog.
3. **55–85 seconds.** Watch S1 receive its alert without refreshing. Acknowledge it. PB-101 and PB-102 show disabled actions. The browser test also tries a direct PB-101 sale and checks HTTP 409. Sell one PB-103 and see 140 become 139. SH-015 remains in transit for interception at S2. S4 receives no task.
4. **85–120 seconds.** Record the two full Kothrud holds. Check FAC shows 400 held of 1,000, 600 outstanding, 100 in transit and 500 sold. Inspect Activity, then refresh both sessions. At S2, trace BILL-0001 to PB-101, SUN-01 and OAT-01. Only SUN-01 has a notice.

**Fixture correction.** S1 received 400 PB-101 and sold 150, leaving **250**. It received 200 PB-102 and sold 50, leaving **150**. The prompt's 300 and 100 split would exceed PB-101 on hand by 50. The app uses the supplied movements and enforces the 250 and 150 limits. Initial affected balances by site are FAC 0, W1 100, W2 100, S1 400, S2 100, S3 300 and S4 0.

### Run your own lot through the network

With the accounts-only setup, register SEED-X with 400 g at SUP-1. At FAC receive it and create FRESH-12, SKU PLAIN, 12 bars, using 150 g. For a blended recipe enter grams for each input and leave unused lots blank. Dispatch all 12 to W1. At W1 receive in Transfers, then dispatch 12 to S1 from Inventory. At S1 receive and sell two. Report a concern on SEED-X from SUP-1 and confirm at FAC. Expect 10 on site and two sold.

## How it works

```mermaid
flowchart LR
  UI[React + Vite] -->|HTTP cookie and JSON| API[Express + Zod]
  API -->|role and site checks| Ops[Operations and queries]
  Ops --> Calc[Pure impact calculator]
  Ops -->|Mongoose transactions| DB[(MongoDB replica set)]
  Ops -->|after commit| Rooms[Socket.IO site rooms]
  Rooms -->|changed ID| UI
```

- [React screens](frontend/src/main.jsx) share navigation and fetch scoped state. [Operations](frontend/src/Operations.jsx) handles data entry, [Review](frontend/src/Review.jsx) compares saved scope with live holds, and [Trace](frontend/src/Trace.jsx) shows stages and a table. Incoming IDs trigger refetches on change and reconnect. Focus and manual refresh give additional recovery paths.
- [HTTP and sockets](backend/src/app.js) use the same [session lookup](backend/src/auth.js). Login uses salted scrypt hashes. A random token lives in an HTTP-only, SameSite=Strict cookie with an eight-hour lifetime. Only its digest is stored. HTTPS enables the Secure flag. Mutations and socket upgrades require the configured origin. The server assigns rooms from authenticated site IDs. Actors and roles never come from mutation payloads.
- [Validation](backend/src/validation.js) defines strict role-specific commands. [Queries](backend/src/queries.js) restrict transfer history to participants outside the factory, restrict receipts and store actions to their owner, and give FAC aggregate sales. Supplier traces show only their own inputs. The trace diagram groups possible delivery sources by stage. No individual bar is serialized.
- [Models](backend/src/models.js) use stable string codes. An Account belongs to a Site. A Lot belongs to its supplier and records factory receipt. A Batch embeds input links with lot codes and grams, plus per-site stock and held counters. Shipments point from sender to recipient and Sales point to the seller and batch. A Notice identifies one lot. A Recall uses the notice ID and freezes affected batches, assigned sites and the impact snapshot. Action rows retain acknowledgments and physical hold increments. Operations store retry receipts. Lookup indexes cover lot inputs, movements, batch recalls, site actions and session expiry.
- [Import](backend/scripts/import.js) verifies and adapts the seven supplied synthetic arrays. The self-contained copy in `backend/fixtures` keeps the API install independent of `RecallChain-Starter`. Originals and both prompt copies are preserved. The adapter maps factory to manufacturer, converts kilograms to integer grams, applies historical receipts and replays 15 shipments and 313 receipts against three batches. No customer names or contact details are needed.

### One confirmation, end to end

React sends `POST /api/actions/confirm` with the notice ID and an `Idempotency-Key` UUID. Express checks origin, session, manufacturer role and body. [The operation handler](backend/src/operations.js) starts a transaction. [Review logic](backend/src/review.js) recomputes impact from a fresh snapshot. [The calculator](backend/src/domain.js) follows only direct input edges, counts each matching batch once and reconciles its units. Confirmation writes the lot gate, batch gates, transit flags, notice timestamp and immutable snapshot together. An overlapping recall returns 409 and identifies the existing recall. After commit the server emits only a changed ID to authorized rooms. Stores fetch their tasks again. The snapshot stays fixed while site actions accumulate.

### Stock and concurrency

For one batch and site, on hand equals local production plus received transfers minus outgoing dispatches and sales. A dispatch leaves stock immediately. A delivery adds it at the recipient once. Flagged shipments stay in transit and cannot be received normally. Across the network, on hand plus in transit plus sold equals production. A recall makes available units zero. Held quantities remain part of blocked on-hand stock. Acknowledgment changes neither balance.

Every production transaction conditionally debits received, unrecalled lots. Every sale, dispatch and receipt writes the same batch document as confirmation. MongoDB write conflicts force transaction retries against current state. A conditional decrement requires enough stock and no recall. The final unit can be sold only once. A hold checks remaining on-hand units in the same write as the increment. Stable operation keys replay identical successful requests and reject changed payloads. Each new partial physical hold is an intentional new operation. Unique notice and acknowledgment IDs and receipt state prevent double counting.

### HTTP surface

| Method and path | Purpose |
| --- | --- |
| GET `/api/demo`, POST `/api/login`, POST `/api/logout` | Demo site list, sign-in and session removal |
| GET `/api/state` | Scoped dashboard and local tasks |
| GET `/api/reviews/:id` | Manufacturer preview or frozen confirmation plus actions |
| GET `/api/trace/:id` | Lot, batch or local receipt with possible sources |
| POST `/api/actions/:type` | `lot`, `receiveLot`, `notice`, `produce`, `dispatch`, `receive`, `sale`, `confirm`, `acknowledge`, `hold` |

JSON errors include an `error` message. Invalid requests return 400, unauthenticated calls 401, forbidden actions 403, unknown or out-of-scope resources 404 and conflicting operations 409. Unknown trace codes show “No matching record”.

## Verification

| Check | Observed result |
| --- | --- |
| Starter and backend `node fixtures/verify.cjs` | Both passed with 1,600 affected and 93 distinct references |
| Independent `npm.cmd ci` and `npm.cmd run lint` | Both apps passed from clean copies using example environments |
| `backend` → `npm.cmd test` | 5 tests passed, 0 failed. Two calculator tests and three real MongoDB integration tests |
| `frontend` → `npm.cmd run build` | Production build passed |
| Chrome demo | Live alert, API block, same-SKU sale, holds, reload, mobile inventory, S2 trace and activity passed |
| Chrome accounts-only | Clean four-role form workflow passed with 10 on site and 2 sold |
| Running development app | Signed in at FAC, verified Live and the pending 1,600-bar preview, signed out |

The integration suite starts an isolated temporary replica on a free port and uses separate test databases. It covers unauthorized access, wrong roles, invalid quantities, retries, receipt ownership, insufficient ingredients, overlap, interception, reconnect, competing sales and a confirmation racing a sale. It cleans up only its own temporary files. Keep `mongod` on PATH. The pinned ESLint 9 line emits an upstream support warning on installation.

For browser checks, build the frontend first. In `backend` start `npm.cmd run browser:api -- demo`. Wait for readiness, then run `npm.cmd run test:browser -- demo` in `frontend`. Repeat with `accounts` in both terminals. The test API creates a disposable replica and seeds only its own test database. It stops after logout or ten minutes. Chrome runs headless using Playwright Core, the built Vite preview on 5181, and the local test API on 4113 for demo or 4112 for accounts. The demo test refreshes the PNGs in `frontend/checks/screenshots`. Use a fresh test API for each run.

## Boundaries and trade-offs

This is a local training application for one trusted network, one factory, one site per account, one-stage recipes and whole units. The loopback replica has no database authentication or redundancy. The built-in accounts are intentionally public demo identities. Production use requires separate credential provisioning, TLS, authenticated database access, backups, monitoring and a deployment-specific security review. The dashboard reads scoped history in full. Large histories would need pagination and server-side summaries. Per-batch updates favor simple consistency over maximum parallelism. One server delivers best-effort live events, with persisted tasks recovering missed messages. There is no disposal, return, recall closure, contamination detection, consumer messaging or regulatory certification.

## Code0 evidence — pending

This implementation and its checks ran outside the Code0 VS Code extension. **Zero verified Code0 activities.** The following are proposed follow-ups only. Personal review and independent verification remain pending.

| Proposed objective for Code0 | Files to inspect | Independent check to perform |
| --- | --- | --- |
| Explain why shared oats cannot pull PB-103 into SUN-01 | `backend/src/domain.js`, `backend/test/impact.test.js` | Rerun the union test and inspect the exclusion in FAC preview |
| Audit access to another store's receipts and actions | `backend/src/queries.js`, `backend/src/app.js` | Compare BILL-0001 at S1 and S2 and review room assignment |
| Reproduce a duplicate partial hold and an over-limit hold | `backend/src/operations.js`, `backend/test/integration.test.js` | Retry one UUID, inspect progress, then attempt 126 after 125 of 250 |
| Review reconnect recovery after a missed recall | `frontend/src/main.jsx`, `backend/test/integration.test.js` | Disconnect S2 before confirmation, reconnect and inspect SH-015 |

Before submission, use Code0 for 3–5 genuine activities. For each, record the actual objective, assistance, accepted or changed suggestions, affected files, independent verification and observed outcome here. Review the screenshots and rehearse the walkthrough personally. Check the staged files exclude local databases, dependencies, builds and private environment files before creating any public repository.
