# Build RecallChain from scratch

You are my implementation partner for Frigga Cloud Labs’ Software Developer Intern assessment. Build, run, debug and test a small working MERN application in this workspace. I need to understand and defend the implementation in an interview. Assume no prior conversation.

## Working agreement and deadline

The submission deadline is 72 hours from the original email. Plan for roughly 20–24 focused working hours, including at least 5 for testing, documentation and a clean setup check. The evaluation weights are implementation 25%, code quality 20%, problem-solving 15%, genuine Code0 usage 15%, functionality and testing 10%, GitHub and documentation 10%, independent understanding 5%.

Inspect the workspace, repository instructions, available tooling and fixtures first. Preserve unrelated work. Give me a short plan with assumptions, then start implementing immediately. Continue through all milestones without waiting for routine approvals. Resolve ordinary implementation choices yourself. When blocked, state the exact issue and continue independent work. Do not stop at scaffolding, a design, a mock dashboard or a long code dump.

Do not read or print secret values, scan personal directories, expose private files, or commit credentials. Use a dedicated local demo database, a separate test database and a placeholder-only .env.example. Never wipe an existing database or overwrite my unrelated work. Prepare a public-repository-ready project locally. Do not push, publish, deploy or contact anyone on my behalf.

## The product

A manufacturer needs to know which finished batches used a suspect ingredient lot, where those units went, what can still be blocked and who has physically isolated stock. Retailers must be able to keep selling unaffected lots of the exact same product.

Use a fictional Maharashtra protein-bar supply chain. One manufacturer coordinates two suppliers, warehouses and retailers. Assume one partner site per account in one trusted supply network. Track individual finished bars as integer quantities and ingredients in integer grams. This is a traceability drill. No automatic detection of contamination, certification of safety, real recall notices to consumers or regulatory claims.

The two-minute demo is the main acceptance criterion. Open the factory and Kothrud retailer in separate browser sessions. Preview supplier notice DEMO-01, explain the affected quantities, confirm the recall, see the retailer alert live, try a blocked sale, sell a different batch of the same SKU, then record a physical hold and see manufacturer progress update. Refresh both pages. Every change must persist.

## Build in this order

1. **First working path, approximately 8 hours.** Get MongoDB, demo logins, the fixture importer, the impact calculation, preview, confirmation and server-side sale blocking working together through a minimal React UI. Write calculation tests alongside the code. Show the result before expanding.
2. **Daily operations, approximately 5 hours.** Make a second empty-data path usable end to end through forms. Include reverse tracing, in-transit handling and site-level physical holds.
3. **Live workflow and UI, approximately 4 hours.** Finish authorized Socket.IO events, reconnect recovery, the trace view, actionable error states and dashboard polish.
4. **Delivery, at least 5 hours.** Run integration and UI checks, fix bugs, verify a clean setup, capture real screenshots and finish documentation. Share a short progress update after each milestone with evidence and one decision I should be able to explain.

If time is tight, drop extras first. No payment processing, AI chatbot, external services, public signup, purchase approvals, multi-level recipes, real SMS, Kubernetes, Redis, microservices or raw TCP. Add optional QR lookup or CSV export only after the core demo and tests pass.

## Practical stack

Use MongoDB, Node.js, Express.js, React with Vite, JavaScript and Socket.IO. Prefer Mongoose, Zod and a small accessible component and styling setup. Use one Express process and one React client in a single npm repository. Keep routes, authorization, validation, business rules and persistence separate. Extract a pure, testable impact calculator. Share domain definitions instead of scattering status strings. Prefer readable functions over frameworks or abstractions I cannot explain.

Use hashed passwords and authenticated sessions or secure HTTP-only cookies with appropriate origin checks. Scope every read, write and socket subscription using the authenticated user's organization and role. Do not accept the actor's identity or role from request bodies. Keep local demo accounts separate from real credentials. For two concurrent roles, document normal and private browser windows or independent browser profiles.

## People and operations

Precreate local demo accounts for the example organizations. Also provide an accounts-only setup in a fresh database with zero operational records. A reviewer must be able to generate new data in the UI without editing JSON. Separate role dashboards can share one layout.

| Role | Actions and visibility |
| --- | --- |
| Supplier | Register their ingredient lots for the factory with code, material and quantity. View their lots and report a concern on one of them with a required reason. |
| Manufacturer | Confirm ingredient receipt once, create a finished batch from one or more received lots with consumed quantities, dispatch to warehouses, review notices, preview impact, confirm recalls and view aggregate progress. |
| Warehouse | Receive incoming shipments, dispatch available stock to retailers, view assigned recall tasks and confirm isolated quantities. |
| Retailer | Receive stock, record a sale by batch with an optional anonymous customer reference, search local receipts, receive alerts and confirm physical holds. |

Provide a simple selector for legitimate partner sites. The sender dispatches and only the intended recipient can receive. Suppliers cannot see retailer customers. Stores cannot read other stores' receipts or actions. Keep customer references pseudonymous. A manufacturer needs aggregated sales counts, not buyer identities.

## MongoDB and data integrity

Use persisted accounts, sites, ingredient lots, production batches, input links, shipments, sales, notices, recalls and site hold records. Merge related records if simpler. Keep an actor and timestamp on operational changes. Use stable internal IDs plus human-readable business codes. Enforce uniqueness in the appropriate organization scope. Index joins by input lot and batch, stock movements by site and batch, and recall lookups by batch. Document how quantities are computed.

- Create production only from available, received ingredient quantities. Deduct inputs and create output once. Block further use of recalled ingredient lots. Never mix kilograms and finished bar units.
- Finished on hand at a site = production there + received shipments − outgoing dispatches − sales. A dispatch immediately leaves origin stock. An in-transit shipment belongs to neither site's on-hand count. Count it once in transit. Forbid negative, fractional finished units, zero, overdrawn and duplicate operations.
- Keep high-risk writes atomic. For example, use a MongoDB transaction and conditional updates to shared stock or batch documents for dispatch, receipt, sale, production and recall. Prevent stale reads from allowing a sale after confirmation. Document the strategy. If using transactions, provide a tested local single-node replica-set setup with initialization and readiness checks, plus setup instructions for an existing replica set. Do not assume a standalone mongod supports transactions.
- Give mutation retries a stable operation key or enforce equivalent unique constraints and conditional state transitions. Two buyers competing for the last unit must produce exactly one successful sale. Repeating a receipt, confirmation or hold must never duplicate counts.
- Return consistent JSON errors and appropriate HTTP codes for invalid input, unauthenticated, forbidden, missing and conflicting operations. Handle loading, empty, disconnected and retry states in React.

## Traceability and recall rules

1. A supplier report creates a pending notice. Preview is read-only. Only the owning manufacturer can confirm. Recompute impact on confirmation against current records. Persist affected batch IDs and the confirmation snapshot. Keep live progress distinct from that snapshot.
2. Trace forward from selected lot IDs through production inputs to distinct finished batches, then to shipments, sites and sales. Follow directed links. Never spread impact through a shared product name, other input, warehouse or retailer. Show the reason each batch is included. A simple set with indexed queries is sufficient for this one-stage recipe.
3. Trace backward from a receipt or finished batch to its factory, input lots and suppliers. For mixed stock, label possible shipment sources accurately. Do not infer an exact shipment or physical unit from a batch alone. An unknown code should say “No matching record”.
4. On confirmation, block new sales and outbound shipments for the affected batches on the server. Flag related in-transit shipments for interception and prevent normal receipt into sellable stock. Leave flagged shipments in the in-transit count until their status actually changes. No need to implement returns or disposal.
5. Separate notification acknowledgment, blocked stock, physical hold and sold units. A hold is a subset of on-hand stock. Validate partial holds against outstanding quantities. Do not subtract them twice. Record progress by site and batch. For overlapping recalls, prevent duplicate active holds on the same stock. A simple option is to reject a second overlapping confirmation with a clear conflict and link to the existing recall.
6. After a successful database commit, use authenticated Socket.IO rooms assigned by the server to notify only authorized sites. Emit minimal event IDs, then refetch authoritative data. Refetch on initial load and reconnect. An offline retailer must see outstanding tasks on return even if it missed the event.

## UI a reviewer can understand

Build a clean operations dashboard with a visible signed-in site, role, connection state and a “Fictional demo” label. Give the user one clear next action. Focus on compact, legible tables and decision-making rather than decorative charts.

- **Manufacturer inbox and review.** Show supplier, lot, reason, affected bars, location breakdown, sold quantities and an explicit confirmation dialog. The preview must explain why PB-103 remains available.
- **Trace explorer.** Search lot, finished batch or receipt codes. Render a readable directed diagram with quantities and a selected-node detail view. Include text labels for status and a table alternative. Use a simple layered layout if a graph library is too expensive.
- **Site operations.** Show incoming transfers, stock by batch, available units, sale form where applicable, open holds and progress. Disable invalid actions with an explanation. Still enforce all rules through the API.
- **Activity.** Show who initiated the recall, which site acknowledged it and which quantities were physically isolated. Use accessible labels, keyboard-friendly dialogs and responsive layouts. No dead buttons, hard-coded dashboard totals or fake live updates.

## Fixtures and expected results

If supplied, run `node fixtures/verify.cjs` first. Load the seven arrays in `fixtures/json/` through an application-specific seed adapter. If using the earlier RecallChain demo archive, also look for `RecallChain/json/` or `json/` and the corresponding verify.cjs. Preserve the originals. Map factory to manufacturer, preserve the string codes, convert kg to grams exactly once and mark historical ingredients as received. Include local-only login accounts. Seed only into a fresh, explicitly selected demo database. Never seed at normal app startup. Verify the imported state through your own API.

If fixtures are absent, create deterministic synthetic equivalents from the following facts. Use the same IDs, split customer-linked sales across exactly 93 demo references and include anonymous receipts. No external API is needed. The supplied fixture contains 313 receipts. That receipt count is not required for a regenerated fallback.

- SUP-1 supplies SUN-01 (16 kg) and SUN-02 (8 kg). SUP-2 supplies OAT-01 (48 kg). FAC makes PB-101 (1,000 CHOCO with 10 kg SUN-01 and 20 kg oats), PB-102 (600 BERRY with 6 kg SUN-01 and 12 kg oats) and PB-103 (800 CHOCO with 8 kg SUN-02 and 16 kg oats).
- Each triple below lists quantities of PB-101, PB-102 and PB-103 in that order. FAC delivers (700,200,400) to Pune W1 and (300,400,400) to Mumbai W2. W1 delivers (400,200,200) to Kothrud S1 and (200,0,100) to Chinchwad S2. W2 delivers (300,200,0) to Dadar S3 and (0,0,400) to Thane S4. SH-015 from W2 to S2 has (0,100,0) still in transit.
- S1 sells (150,50,60), S2 sells (100,0,30), S3 sells (120,80,0), S4 sells (0,0,90). BILL-0001 is two PB-101 units at S2 and is included in those sales. DEMO-01 is a pending SUP-1 notice for SUN-01.

### Acceptance checks on a fresh snapshot

| Action | Expected result |
| --- | --- |
| Preview SUN-01 | PB-101 and PB-102 only. 1,600 affected = 1,000 on site + 100 in transit + 500 sold. Of the sold units, 350 have references across 93 distinct customers and 150 are anonymous. |
| Breakdown by site | W1 100, W2 100, S1 400, S2 100, S3 300, S4 zero. No automatic stock changes during preview. |
| Other previews | SUN-02 yields 800. OAT-01 yields 2,400. A union of SUN-01 and OAT-01 yields 2,400 unique units in the calculator. |
| Search BILL-0001 as S2 | PB-101 traces to SUN-01 and OAT-01. Only SUN-01 has a notice. |
| Confirm DEMO-01 | S1 sees the alert without refresh. SH-015 is flagged. S4 gets no action. A direct sale request for PB-101 fails without changing stock. |
| Same product, different batch | S1 starts with 140 units of PB-103. Selling one succeeds and leaves 139. |
| Physically hold S1 stock | 300 PB-101 and 100 PB-102 held. Show 400 held of 1,000 on site, 600 still to hold, 100 in transit and 500 sold. Repeating the same request changes nothing. |
| Fresh data test | In an accounts-only database, register and receive a new lot, make 12 bars, send all 12 through a warehouse to a retailer, sell 2 and confirm recall. Expect 10 on site and 2 sold with entirely new IDs. |

## Tests, documentation and Code0 evidence

- Use automated domain tests and real MongoDB integration tests with isolated data. Cover the table above, wrong-role and cross-site attempts, invalid quantities, duplicate receipt/hold, insufficient ingredients, simultaneous last-unit sales and a reconnect. Test the critical two-session path in a browser if available. Run lint, tests and production build. Fix failures and rerun. Never report unexecuted tests as passing.
- Supply a root lockfile and predictable npm commands for setup, accounts-only seed, demo seed, development, lint, tests and build. Verify startup from a clean copy. Provide Windows PowerShell-friendly instructions. Capture actual screenshots of the review, live retailer state and hold progress when possible. Never fabricate screenshots or results.
- The employer requires the **Code0 VS Code extension** for 3–5 actual development activities. If working inside Code0, document only tasks actually done through it. If running in another agent, create a clearly marked pending log and propose four concrete Code0 follow-ups against the implementation. Never attribute another tool's work to Code0. For each real activity record the prompt or objective, assistance, what was accepted or changed, files, independent verification and observed outcome. Leave my personal checks pending until I confirm them.
- Suggested Code0 activities are checking the shared-oats false-positive case, auditing cross-site access, reproducing a duplicate hold and reviewing reconnect recovery. Use actual evidence. Include the verified activities in the README before submission.
- README must cover the problem, features, roles, stack, architecture diagram, schema relationships, setup, run commands, demo access, screenshots or demo, test results, synthetic data provenance, limitations and Code0 experience. Include a short demo walkthrough and explain trade-offs. No secrets, generated build folders, private customer data, node_modules or fabricated Git history.
- Finish with a concise report of what works, commands actually run, exact test results, outstanding blockers and a two-minute demonstration script. Explain one complete request from React through Express and MongoDB to Socket.IO, the stock invariant, concurrency protection and why the same SKU can remain on sale. Flag remaining genuine Code0 work and submission steps explicitly.

Start now. Build the smallest complete workflow first and keep it runnable as you expand.
