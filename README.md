# RecallChain

When a supplier reports a suspect ingredient, a manufacturer needs to answer three questions quickly. Which batches used the lot? Where are the affected bars now? Which sites have physically isolated them?

RecallChain follows ingredients through production, deliveries and retail sales. It blocks affected stock and tracks how much has been isolated while allowing unrelated batches of the same product to stay on sale. **A new manufacturer starts with an empty network.** All partners, lots, quantities, sales and notices can be entered through the web app.

[Run the review](#run-the-review) · [Persistent setup](#run-locally) · [Create a network](#create-a-network) · [Two-minute demo](#two-minute-demo) · [Architecture](#architecture) · [Tests](#verification) · [Code0 activities](#code0-development-activities)

## Run the review

Use this one-terminal setup to try the full app from a fresh clone. Install Git, Node.js 20.15 or later with npm, and MongoDB Community Server. Make sure `mongod --version` works in your terminal. The review starts its own local replica set, API and built React client. No private settings, hosted database, existing account or separate MongoDB service is required.

Run these commands in PowerShell from the folder where you want the checkout. If the repository is already open, start at the first `npm.cmd` command from the repository root. On macOS or Linux use `npm` instead of `npm.cmd`.

```powershell
git clone https://github.com/Dgpatil98600/Supply-Chain-Product-Recall---Traceability.git RecallChain
Set-Location .\RecallChain
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
npm.cmd --prefix backend ci
npm.cmd --prefix backend run review -- ../frontend/dist
```

Wait for **RecallChain review ready** and open [http://127.0.0.1:4180](http://127.0.0.1:4180). Keep the terminal open.

| What to check | How to try it | Expected result |
| --- | --- | --- |
| Existing recall | Choose **Try fictional demo**, select Demo Bar Works (FAC) and sign in. In a private window sign in as Kothrud Store (S1). Confirm DEMO-01 at FAC. | The retailer receives an alert, PB-101 and PB-102 are blocked and PB-103 stays available. Follow the [two-minute walkthrough](#review-checklist). |
| New data | Choose **Create account** with a test email and a new password. [Invite sites and enter your own transactions](#create-a-network). | The new manufacturer sees an empty network. Four roles can complete the 12-bar workflow below. |

**Review data is temporary.** Press Enter in the terminal to stop and discard it. Repeating the last command starts a fresh review. Use the [persistent setup](#run-locally) to keep accounts and transactions between runs. Both modes use local browser cookies, so use separate browser profiles if running them at the same time.

**Optional automated walkthrough.** With Chrome installed, start a fresh review and run `npm.cmd --prefix frontend run test:browser -- review` in a second terminal from the repository root. This performs the recall and registers four new accounts against the running review. It changes the temporary data, so restart the review before trying the same steps manually.

![Recall center after a new network produced 12 bars, sold two and isolated the remaining ten](frontend/checks/screenshots/registered-review.png)

[Sign in](frontend/checks/screenshots/login.png) · [Connected partners](frontend/checks/screenshots/partners.png) · [Recall preview](frontend/checks/screenshots/review.png) · [Live store alert](frontend/checks/screenshots/retailer.png) · [Physical holds](frontend/checks/screenshots/progress.png) · [Receipt trace](frontend/checks/screenshots/trace.png) · [Mobile inventory](frontend/checks/screenshots/mobile.png)

## Who does what

| Role | Daily work | During a recall |
| --- | --- | --- |
| Manufacturer | Create a network, invite or revoke pending partners, receive ingredients, make batches, dispatch stock | Review supplier notices, preview impact, confirm the recall, monitor holds and export CSV |
| Supplier | Register ingredient lots in grams, check factory receipt and trace their use | Report a concern against a lot that belongs to the supplier |
| Warehouse | Receive from the factory and dispatch to retailers | Intercept flagged shipments, acknowledge the alert and record quantities isolated |
| Retailer | Receive deliveries, record sales and look up local receipts | Stop affected sales, keep unaffected batches available, acknowledge and record holds |

## Run locally

Tested on Windows with Node.js 20.15.1, npm 10.9.2 and MongoDB Community 8.0.0. Install Node.js with npm and MongoDB Server. Chrome is only needed for the automated browser tests. Use `npm` in place of `npm.cmd` on other platforms.

### First-time setup

Open PowerShell in the repository root, the folder containing `backend` and `frontend`. If you are in `backend\src`, run `Set-Location ..\..` first. Run this block once before starting the servers. It preserves any existing environment files.

```powershell
node --version
npm.cmd --version
mongod --version

Set-Location .\backend
if (!(Test-Path -LiteralPath .env)) { Copy-Item .env.example .env }
npm.cmd ci
Set-Location ..\frontend
if (!(Test-Path -LiteralPath .env)) { Copy-Item .env.example .env }
npm.cmd ci
Set-Location ..
```

Keep the API configuration in `backend\.env` and the React configuration in `frontend\.env`. The API always finds its file relative to `backend\src\database.js`. You can launch it from different folders without copying `.env` into `src`.

### Start the app

Use three PowerShell terminals. Start each in the repository root, run the blocks in order and leave each terminal open. On later runs, start here.

#### Terminal 1 — MongoDB

```powershell
Set-Location .\backend
npm.cmd run db
```

Wait for **RecallChain replica set ready**. The [helper](backend/scripts/replica.js) uses loopback port 27181, initializes a single-node `rcLocal` replica set and waits for a writable primary. Data persists in `backend/.local/mongo`. Keep the terminal open. An existing standalone MongoDB service on 27017 can continue running.

#### Terminal 2 — Node.js and Express API

```powershell
Set-Location .\backend
npm.cmd start
```

Wait for **RecallChain API ready**. The default API address is `http://127.0.0.1:4100`. No seed step is needed.

If your terminal is **already in `backend\src`**, use this command instead of the Terminal 2 block. The command ends at `.js`.

```powershell
node server.js
```

From `backend`, `node src/server.js` runs the same server and `npm.cmd run dev` restarts it when code changes. Choose just one API command.

If you still have an older local `.env` from a seeded drill, use `node --env-file=.env.example src/server.js` in `backend` to run the default local configuration without overwriting your file. Use the same database on later starts to find your registered accounts.

#### Terminal 3 — React frontend

```powershell
Set-Location .\frontend
npm.cmd run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Use this exact origin for the cookie, API and live connection. To try the production build locally, stop the frontend development server, then run `npm.cmd run build` and `npm.cmd run preview` in `frontend`.

Stop the frontend, then the API, then MongoDB with Ctrl+C in their respective terminals.

### Troubleshooting startup

| Symptom | What to do |
| --- | --- |
| `mongod` is not recognized | Add the MongoDB Server `bin` folder to PATH, reopen PowerShell and check `mongod --version`. |
| Missing API settings | Check the named keys in `backend\.env`. If the file is missing, run the first-time setup. Restart the API after edits. |
| MongoDB connection or replica readiness error | Wait for Terminal 1 to finish initializing. For the local helper, use the connection setting from `backend\.env.example`, including port 27181 and replica set `rcLocal`. |
| Port already in use | Check for an existing instance first. If the app is already running, open the frontend. Restart only the service you changed. |
| 401 from `/api/state` while signed out | The API is reachable. Sign in or create a manufacturer account through the frontend. |

To check the frontend and its connection to the API from another PowerShell terminal, run the commands below. Both return `200` when the app is ready, even before login.

```powershell
(Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:5173/').StatusCode
(Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:5173/api/demo').StatusCode
```

### Configuration

Each app owns its manifest, lockfile, dependencies, environment and scripts. No root install is required. The Vite server uses `WEB_PORT` and `API_TARGET` for the browser origin and reverse proxy. The browser calls relative `/api` and `/socket.io` paths. Keep all database settings in the ignored `backend/.env`.

| Backend setting | Purpose |
| --- | --- |
| `MONGO_URI` | Connection to a writable replica set. The example points at the local helper. |
| `DB_NAME` | Account and session database, default `recallchain`. Use 1–35 letters, digits, underscores or dashes. |
| `PORT` and `WEB_ORIGIN` | API port 4100 and the exact trusted browser origin. Change both apps together if moving ports. |
| `DEMO_LOGIN` | Disabled by default. Enables access to fictional sites only when a demo database has been seeded. |

For an existing replica set, skip Terminal 1 and set the connection privately. The database user needs permission to run transactions and create databases, collections and indexes for `DB_NAME` and its generated network databases. A standalone server cannot run these transactions. A 403 on sign-in usually means the browser origin differs from `WEB_ORIGIN`.

## Create a network

1. The manufacturer selects **Create account**, enters a site name, city, work email and a password of at least 12 characters. Registration signs the user in and opens **Partner network**.
2. Select **Invite partner**, enter the partner's email and assign supplier, warehouse or retailer. Copy the one-time code and share it privately. The app displays it once. It does not send email. Codes expire in 24 hours. Revoking an invitation or issuing a replacement invalidates the previous code.
3. The partner opens **Join a network** on the sign-in screen and enters the invited email, code, site details and a new password. The role comes from the invitation. The site appears in the manufacturer's list automatically.
4. Add at least one site of each partner role to run a complete transfer. Use a distinct email for each account. Use separate browser profiles for simultaneous roles because tabs in the same profile share a session. For sequential testing, sign out and sign back in as each participant.

![A manufacturer with three newly registered partners](frontend/checks/screenshots/partners.png)

### Walk a new lot through the network

The codes below are examples to enter. Any unused business codes work. Quantities are integer grams for ingredients and integer bars for finished stock.

| Step | In the app | Expected result |
| --- | --- | --- |
| Supplier | In Inventory, register `SEED-X` with 400 g of seeds | The factory can see the incoming lot |
| Manufacturer | Receive it. Create `FRESH-12`, SKU `PLAIN`, 12 bars, using 150 g | 250 g remain, 12 bars are available |
| Manufacturer | Dispatch 12 bars to the warehouse | 12 are in transit |
| Warehouse | Receive in Transfers and dispatch 12 to the retailer from Inventory | The retailer sees an incoming shipment |
| Retailer | Receive it and record a sale of 2 | 10 remain, and Receipts shows a new receipt code |
| Supplier | Report a concern for `SEED-X` | A pending notice reaches Recall center |
| Manufacturer | Review the preview and confirm the recall | 12 affected, 10 on site, 2 sold. New sales of that batch are blocked |
| Retailer | Acknowledge and record a hold of 10 after isolating them | The factory sees 10 of 10 held, including after refresh |

Use **Trace explorer** to search a lot or batch. Retailers can also open a receipt from their own site. The diagram and table show ingredient usage and movement quantities. Deliveries before the sale are possible sources because individual bars are not serialized. The `BILL-` prefix is reserved for receipts. Lot and batch codes are unique within a network.

## Two-minute demo

If you used **Run the review**, go straight to the [review checklist](#review-checklist). The sample history is already loaded.

For the persistent three-terminal setup only, stop the API and use a **fresh** database name in its terminal. Leave the database and frontend running.

```powershell
Set-Location backend  # Omit when already in backend
node fixtures/verify.cjs
$env:DEMO_LOGIN = 'true'
$env:DB_NAME = 'recallchain_demo_round1'
npm.cmd run seed:demo
npm.cmd start
```

Select **Try fictional demo** from sign-in. Choose a site, then **Sign in**. Names for the seed must start with `recallchain_demo` or `recallchain_accounts` for the corresponding command, with optional lowercase alphanumeric suffixes separated by underscores. The seed refuses an occupied database. Use a new suffix for a fresh drill. Restart the API in a new terminal to return to the regular settings. Never enable fictional sign-in on a public service.

### Review checklist

| Time | What to show |
| --- | --- |
| 0–30 seconds | Open Demo Bar Works (FAC) and Kothrud Store (S1) in separate profiles. Check both say **Live**. At FAC open DEMO-01 for SUN-01. PB-101 and PB-102 used this lot. PB-103 uses SUN-02, even though it shares SKU CHOCO and oats with PB-101. |
| 30–55 seconds | Show 1,600 affected bars = 1,000 on site + 100 in transit + 500 sold. Of those sold, 350 have 93 distinct references and 150 are anonymous. Export the preview, then confirm in the dialog. |
| 55–85 seconds | Watch the alert arrive at S1. Acknowledge it. PB-101 and PB-102 are blocked. Sell one PB-103 and see 140 become 139. SH-015 is flagged for interception at S2. S4 receives no task. |
| 85–120 seconds | Record 250 PB-101 and 150 PB-102 held at S1. FAC shows 400 held of 1,000, 600 outstanding, 100 in transit and 500 sold. Export the confirmed report and reload both windows. |

The supplied movements give Kothrud 400 − 150 = **250** PB-101 and 200 − 50 = **150** PB-102. The original suggested 300/100 split would overdraw PB-101 by 50. The other affected on-site quantities are 100 at each warehouse, 100 at Chinchwad and 300 at Dadar. At Chinchwad (S2), trace `BILL-0001` to PB-101, SUN-01 and OAT-01. Only SUN-01 has a notice.

For just the nine fictional accounts and no operations, use `recallchain_accounts_round1` with `npm.cmd run seed:accounts`. The [fixture adapter](backend/scripts/import.js) consumes [seven synthetic arrays](backend/fixtures/json), converts kilograms to grams once, preserves the business codes and replays 15 shipments and 313 receipts. Normal signup never uses these fixtures.

## Architecture

| Layer | Implementation |
| --- | --- |
| Frontend | React 19, Vite, JavaScript, CSS, Lucide, Socket.IO client |
| Backend | Node.js, Express 5, Zod request schemas, Socket.IO |
| Persistence | MongoDB replica set and Mongoose transactions |
| Verification | Node test runner, Playwright Core with Chrome, ESLint |

```mermaid
flowchart LR
  UI[React client] -->|HTTP and session cookie| API[Express and Zod]
  API -->|Account and invitation checks| Auth[(Identity database)]
  API -->|Server-selected network| Ops[Operations and queries]
  Ops --> Calc[Impact calculator]
  Ops -->|Transactions| DB[(Network database)]
  Ops -->|After commit| Rooms[Socket.IO site rooms]
  Rooms -->|Refresh signal| UI
```

- [Client](frontend/src/main.jsx) handles navigation and scoped data. [Partner management](frontend/src/Partners.jsx), [operations](frontend/src/Operations.jsx), [review](frontend/src/Review.jsx) and [trace](frontend/src/Trace.jsx) use the same [API client](frontend/src/api.js).
- [Registration](backend/src/enrollment.js) stores accounts, invitations and sessions in the identity database. New manufacturers receive separate [network databases](backend/src/workspace.js) on the same replica set and connection pool. Partner registration consumes an invitation and creates the site and account in a transaction. The session selects the network. Business queries never accept a client-supplied database name.
- [Authentication](backend/src/auth.js) uses salted scrypt password hashes and random eight-hour sessions. The browser receives an HttpOnly, SameSite=Strict cookie with Secure enabled for HTTPS. Session and invitation tokens are stored as digests. Signing in replaces the previous browser session. Logout, replacement and expiry revoke the corresponding live connection.
- [Data model](backend/src/models.js) links each supplier lot to its factory receipt. A batch stores the input lots and grams, with stock and held quantities per site. A shipment records sender, destination and receipt. A sale records the retailer and batch. A notice identifies one suspect lot. The confirmed recall freezes its affected batches, sites and quantities. Acknowledgments and holds are separate actions.
- [Scoped queries](backend/src/queries.js) limit suppliers to their ingredients, retailers to their receipts and partners to transfers involving their own site. The factory sees aggregate sales. Use pseudonymous customer references only.

### Following one confirmation

1. React posts the notice ID and an `Idempotency-Key` UUID to `/api/actions/confirm`. [Express](backend/src/app.js) checks origin, session, role and [input](backend/src/validation.js).
2. [Operations](backend/src/operations.js) starts a transaction. [Review](backend/src/review.js) reloads current movements. The [calculator](backend/src/domain.js) follows direct lot inputs, counts each affected batch once and checks balances by site and batch. A shared SKU or warehouse cannot spread a recall.
3. MongoDB commits the ingredient and batch blocks, interception flags, confirmation timestamp, operation receipt and frozen snapshot together. An overlapping confirmation returns 409 with the existing recall ID.
4. Socket.IO sends a small change notification to authorized rooms. Clients fetch fresh state on connection, on changes and after reconnect. If a refresh fails, the last view is marked **Stale** and open forms block submission until a retry succeeds.

### Stock and concurrency

For each site and batch, **on hand = production + received − dispatched − sold**. A dispatched transfer is counted once in transit until receipt. A flagged transfer stays in transit for interception. Across the network, on hand + in transit + sold equals production. Held stock is a subset of on-hand stock. Acknowledgment has no effect on quantities.

Production conditionally deducts grams from received, unrecalled lots. A second worker consuming an ingredient leaves the original draft visible for correction. Sales, dispatches, receipts, holds and confirmation update the same batch record. Conditional updates and transaction retries prevent overspending and stale sales. Retrying the same successful operation key and payload returns its original result. Changing the payload with a used key returns 409.

### API overview

All POST requests require the configured Origin. Authenticated operations use the session cookie.

| Method and path | Purpose |
| --- | --- |
| POST `/api/register` | Create a manufacturer with `email`, `password`, `name` and `city`, or include `invite` to join a network |
| POST `/api/login`, `/api/logout` | Sign in with email as `account` and a password, or end the session |
| GET `/api/state` | Site dashboard, inventory, movements and tasks |
| GET or POST `/api/invitations` | List pending invitations or issue one for an email and partner role |
| POST `/api/invitations/:id/revoke` | Invalidate a pending invitation in this network |
| GET `/api/reviews/:id` | Factory preview or confirmation with live actions |
| GET `/api/reviews/:id/report.csv` | Download a manufacturer report |
| GET `/api/trace/:id` | Follow a lot, batch or local receipt |
| POST `/api/actions/:type` | `lot`, `receiveLot`, `produce`, `dispatch`, `receive`, `sale`, `notice`, `confirm`, `acknowledge`, `hold`. Requires an `Idempotency-Key` UUID |
| GET `/api/demo`, POST `/api/demo-login` | List fictional sites or access a fictional site when explicitly enabled |

Errors use a JSON `error` message. Common responses include 400 for invalid input, 401 for expired or missing authentication, 403 for forbidden actions, 404 for unknown or inaccessible records, 409 for conflicts and 429 for rate limiting.

**CSV reports.** Use the `Total` row or sum the detail rows separately. Preview hold fields are blank. Confirmation quantities stay fixed while held, outstanding and acknowledgment fields reflect the download time. Older snapshots without a per-batch sales split use `Site total` rows. [The exporter](backend/src/report.js) rejects inconsistent quantities and excludes customer references and receipt numbers.

## Verification

Both applications installed independently from their lockfiles in a clean copy. Startup with example settings, registration, sign-out, sign-in and an empty inventory were verified in Chrome.

```powershell
# In backend
npm.cmd run lint
npm.cmd test
```

```powershell
# In frontend
npm.cmd run lint
npm.cmd run build
```

Both lint runs and the production build passed. The backend suite passed **24 tests, 0 failures** across four impact calculations, fourteen MongoDB integration tests and six CSV tests. The startup test runs `node server.js` from `backend/src` with only the parent `backend/.env` present and verifies the API against an empty database. Other tests cover invitation expiry and concurrent redemption, isolated networks reusing codes, cross-site access, competing sales, competing code reservations, receipt races, duplicate retries and confirmation against stale previews. Tests use disposable replica sets.

For each browser check, start the API in the backend terminal. Wait for **Browser test API ready** and run the frontend command in a second terminal. Finish one row before starting another.

| Backend | Frontend | Observed result |
| --- | --- | --- |
| `npm.cmd run browser:api -- register` | `npm.cmd run test:browser -- register` | Passed from zero records. Four accounts, sign-in, invitations, dispatch, sale, recall and 10 held after reload |
| `npm.cmd run browser:api -- accounts` | `npm.cmd run test:browser -- accounts` | Passed. Competing production preserved the draft and the corrected recipe led to 10 on site and 2 sold |
| `npm.cmd run browser:api -- demo` | `npm.cmd run test:browser -- demo` | Passed. Live alert, 503 retry, offline recovery, blocked sale, 139 unaffected bars left, 400 held, export, mobile layout and trace |

The test API uses port 4114, 4112 or 4113 respectively. Playwright runs installed Chrome against the built Vite preview on port 5181. Each run needs a new test API, which stops after completion or ten minutes. Screenshots go to `frontend/.local/checks` by default. Append `--screenshots` to the registration and demo frontend commands to update the published images.

## Known limitations

- The clean install on Node.js 20.15.1 reported two critical npm audit findings for the backend's `mongoose` and `mongodb` packages. Use test data on loopback for evaluation. Before deploying, move to a supported Node.js and driver combination, rerun `npm.cmd --prefix backend audit` and repeat the integration tests.
- Each account represents one site in one network. Invitations are delivered manually. Email ownership verification, password recovery and user offboarding are outside the current scope.
- Each network has a single manufacturer and a one-stage recipe. Holds and interceptions are operational records. The app does not perform safety certification, notify consumers, track disposal or close a recall.
- The default setup runs on loopback. A public deployment needs HTTPS, private database access, backups, registration controls and application monitoring. The in-memory rate limiter and Socket.IO rooms assume one API process. The database-per-network design is intended for small deployments.
- Inventory and history are fetched as a site snapshot. Large histories need pagination. The current ESLint 9 toolchain reports an upstream support warning during installation.

## Code0 development activities

The initial implementation used Codex. During the following three changes, Codex operated the existing [Code0 VS Code extension](https://marketplace.visualstudio.com/items?itemName=frigga.code0) conversation to request design and debugging advice. Codex applied the changes and ran the checks separately. The later account, invitation and network isolation work used Codex alone. The results below are automated checks. Personal verification by the applicant is pending.

### 1. Recover a sale form after a failed refresh

**Question.** How can a browser test reproduce a 503 while a retailer has a sale open and the factory confirms a recall?

**Code0's input and decision.** Code0 suggested intercepting requests with Playwright and checking the stale indicator, disabled action and restored state. The final test intercepts only the store's `/api/state` request. It waits for observable UI changes and a successful retry response, avoiding timing guesses and keeping the real factory event.

**Check and outcome.** In the Chrome demo, S1 kept the two-bar draft through the 503. After **Retry refresh** the store saw DEMO-01 and the sale stayed blocked. A direct sale request returned 409. [d62e1db](https://github.com/Dgpatil98600/Supply-Chain-Product-Recall---Traceability/commit/d62e1dbc9c29f892f311880ca378863f776ae0a8) changes `frontend/src/api.js`, `frontend/src/Operations.jsx` and `frontend/checks/browser.mjs`.

### 2. Reconcile physical holds in CSV reports

**Question.** How can a report prevent unmatched hold actions from changing the total without appearing in a site row?

**Code0's input and decision.** Code0 proposed matching holds to confirmed site and batch pairs, accumulating quantities and comparing detail with the total. Its suggested stock equation counted holds twice. The implementation treats holds as part of on-hand stock and checks each batch limit even when older reports only display site totals.

**Check and outcome.** The new tests reproduced an unmatched hold and an over-limit legacy hold. All six report tests now pass. Two increments totaling 250 at Kothrud are valid for PB-101, 251 is rejected, and acknowledgment adds zero bars. [d72090c](https://github.com/Dgpatil98600/Supply-Chain-Product-Recall---Traceability/commit/d72090ce9cc92930141a91715abcb2ac2563e73b) changes `backend/src/report.js` and `backend/test/report.test.js`.

### 3. Keep every selected ingredient visible during production

**Question.** What happens if another batch consumes a selected ingredient while a factory worker edits a recipe?

**Code0's input and decision.** Code0 suggested tracking quantities locally, checking them against current balances and blocking submission on depletion. The form keeps depleted rows visible and stores the draft in memory for the lifetime of the dialog. The test uses an actual competing `produce` request because receiving a lot cannot consume its stock.

**Check and outcome.** In the original Chrome workflow, the oats field disappeared. With the fix, the draft kept 50 g of oats and 150 g of seeds and blocked submission. After the worker explicitly cleared the oats, the request contained exactly the 150 g seed input. The four-role drill proceeded to 10 bars on site and 2 sold. [a8210b8](https://github.com/Dgpatil98600/Supply-Chain-Product-Recall---Traceability/commit/a8210b820ec625fb0a08e7390d4e5d605725baf5) changes `frontend/src/Operations.jsx` and `frontend/checks/browser.mjs`.
