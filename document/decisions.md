# Decisions

D-LOCAL: Local-only until auth + TLS are in place. Hosts bound to 127.0.0.1. Ports 3417/8417/5417 via env. AWS hosting is a later, separate task.

D-LOCAL-2: Postgres credentials come from env; defaults are local-dev only.

D-UI-1: The session holds multiple scan results in memory. The account switcher switches between them. Credentials are never kept after a scan; rescanning requires re-entering them. No browser storage.

D-UI-2: "Connected" means at least one completed scan in the session. `/` goes to `/investigate` if connected, otherwise to `/accounts` (redirect work is Phase C).

D-UI-3: Demo Mode is gated by `NEXT_PUBLIC_ENABLE_DEMO_MODE` (true in `.env.example`, false for hosted builds). The toggle is off by default. Demo Mode is built in Phase F, not in Phase B (the variable is not added to `.env.example` or compose until then).

D-UI-4: The only read-only wording allowed is "Read-only API calls · credential permissions not verified", until permission verification exists.

D-UI-5: The old landing hero is dropped. The Accounts page gets a short intro panel when nothing is connected (Phase C).

D-UI-6: The region control shows the active scan's region only. "All regions" is shown disabled; multi-region scans are planned (plan G2). The control never filters or rescans.

D-UI-7: Savings are shown as "Not estimated" until the backend provides them. The frontend never computes a savings figure.

D-UI-8: Workload Intelligence, Architecture Explorer, AI Investigation and Migration Architect show only a "Planned" page in live mode. Demo visuals for them are Phase F and Demo Mode only.

D-UI-9: No frontend test runner, ESLint or visual-regression tool is added without separate approval. Verification is `npm run build` plus a manual visual checklist.

D-UI-10: Amounts are shown in the currency the API returns. The UI never converts currencies.

D-UI-11: Line endings are LF, enforced by `.gitattributes`. New and edited files use LF.

D-INV-1: AWS inventory uses per-service read-only describe/list calls across all enabled regions; no Resource Explorer or AWS Config. Region filtering happens in the browser on scan results.
