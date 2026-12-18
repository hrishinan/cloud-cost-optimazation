# Cloud Cost Optimisation: Project Source of Truth

**This file (`document/claude.md`) is the single source of truth for the project.** Read Part A first. Parts B and C are the preserved audit and implementation history.

Last updated: 2026-11-24. Everything here is based on files and command output seen in this repository. Claims are labelled **Verified** (seen in code or tool output), **Unverified** (not executed or not confirmed), or **Decision needed** (not decided by the project owner; do not assume).

## Document map
| Part | Content | Where |
|---|---|---|
| **A** | Project overview, confirmed requirements, workflow rules, **NEXT ACTION**, roadmap, progress tracker, risks, superseded statements | this section |
| **B** | Original read-only audit (sections 1 to 14) and the frontend audit (F1 to F9): architecture, code walkthrough, configuration, security, improvement lists | after the `PART B` marker |
| **C** | Implementation history, in chronological order: Frontend Fixes Phase 1, Phase 2 and Backend Validation-Error Security Review, Backend Security Fix, Backend Development and Test Setup | after Part B (each has its own `#` heading) |

Parts B and C are kept word for word. Where they disagree with Part A, **Part A wins** (see "Superseded statements").

---

# PART A: PROJECT SOURCE OF TRUTH

## A1. Project overview

An **internal cloud infrastructure analysis and cost optimisation tool**. It is not a large-scale multi-tenant SaaS platform. (The original README describes a SaaS MVP; see "Superseded statements".)

### Confirmed requirements (stated by the project owner)
1. AWS users provide an **access key ID and secret access key**.
2. GCP users provide a **service-account JSON key**.
3. The application must remain **strictly read-only**.
4. Analyse existing cloud infrastructure and understand how resources are used.
5. Collect available **historical cloud metrics**: CPU, memory, network, storage and other relevant metrics.
6. Analyse **billing and resource utilisation**.
7. Let users provide **workload context** describing the purpose and requirements of their infrastructure.
8. Generate recommendations from **actual cloud data, deterministic calculations and AI-assisted explanations**.
9. Suggest better configurations and architectural alternatives **where supported by evidence**.
10. Produce an **interactive dashboard and downloadable reports**.
11. **Never automatically modify customer infrastructure.**

### Not decided (Decision needed; do not assume)
- Which AI model/provider is used, where it runs, and what data may be sent to it (customer cloud data privacy).
- Report formats (PDF, CSV, HTML, other).
- Whether the tool needs user login, and who may use it (internal network only, SSO, none).
- Whether credentials are ever stored. Current behaviour: not stored, sent with each request (Verified in `routes.py`).
- Whether PostgreSQL is used and for what (history, workload context, reports). Currently unused (Verified).
- Whether Azure is in scope. Currently shown as "Coming soon" only.
- Deployment target. The repo hard-codes IPs `34.93.14.133` (compose) and `34.47.220.204` (CORS); ownership not confirmed.

### Technical constraints that follow from the requirements
- Read-only: every cloud call must be a describe/get/list/query. **Verified** for current code: STS `GetCallerIdentity`, Cost Explorer `GetCostAndUsage`, EC2 `Describe*`, CloudWatch `GetMetricStatistics`, RDS `DescribeDBInstances`, GCP BigQuery `SELECT` queries and Compute Engine `aggregated_list`. (BigQuery queries create query jobs; they do not change infrastructure, but the service account needs the Job User role.) No create, modify or delete calls exist.
- Memory metrics are **not available by default** on either cloud. AWS EC2 memory requires the CloudWatch agent; GCP VM memory requires the Ops Agent. Recommendations must say "memory unknown" when absent, not guess. (General platform knowledge; needs confirmation per customer account.)
- Raw access keys and service-account keys are the approved onboarding method, so the security work is about handling them safely (HTTPS, no storage, no logging, least-privilege read-only policies, safe error responses), not replacing them with role assumption. The earlier audit recommendation to move to `sts:AssumeRole` is **superseded** (kept as an optional future option only).

---

## A2. PROJECT WORKFLOW (permanent rules)

Every developer and AI agent follows this for every feature, fix or requirement:

1. **Document first.** Write the new requirement or change in this file (what, why, scope, out of scope, acceptance criteria) before touching code.
2. **Review.** The project owner reviews the requirement and implementation plan. Open questions go under "Decision needed". Nothing is assumed.
3. **Implement only after scope is clear and approved.** Smallest change that meets the criteria. No unrequested refactors. No installs, CI changes, Git operations, deployments or infrastructure changes unless explicitly approved.
4. **Test and record actual results.** Run the checks. Record the command, the date and the real output summary (pass/fail counts, errors). If something cannot be run, say so and why.
5. **Update this file after implementation.** Move the item in the progress tracker, update "NEXT ACTION", add a history entry in Part C.
6. **Preserve history.** Do not delete earlier decisions or findings. Correct them by adding a dated note or a row in "Superseded statements".
7. **Never claim completion without evidence.** "Done" requires cited evidence (test output, diff, file inspection). Static reading is labelled "static review only".
8. **Safety rules always apply:** read-only against customer clouds; never log or print credentials; never commit credentials; use dummy values in tests; keep error responses free of submitted data.

---

## A2a. Manual checks (there is no CI)
Because no CI runs, a change is not verified until these have been run by hand and the results recorded in Part C:
- Backend tests (from `backend/`, venv Python 3.12): `.venv\Scripts\python.exe -m pytest -v` (last recorded result: 12 passed on 2026-11-24).
- Frontend build and type check (from `frontend/`): `npm install`, then `npm run build` (Next.js runs TypeScript checks during the build). Last recorded result: 2026-11-24, `npm install`, `tsc --noEmit` and `npm run build` all exited 0 (Part C). After the lockfile exists use `npm ci`. Requires Node 18.18+ (Node 24.15.0 used).
- `git diff --check` (needs Git; only when Git use is permitted).
Nothing runs these automatically on commits or pushes.

---

## A3. NEXT ACTION

**Task: install the backend development dependencies in an isolated virtual environment and run the existing test suite (Phase 0, item 0.1).**

Status (updated 2026-11-24): **COMPLETED (item 0.1).** First attempt via `pip.exe` was blocked by Application Control; the owner-approved retry with `.venv\Scripts\python.exe -m pip install -r requirements-dev.txt` succeeded and `python -m pytest -v` gave **7 passed, 1 warning**. Evidence: "Phase 0.1 retry" in Part C. The acceptance criteria below were met; the next recommended action is listed at the end of the retry log (item 0.2 and 0.3 need owner approval).

Prerequisites
- Owner approves installing packages and creating `backend/.venv` (it is already in `.gitignore`).
- Python 3.12 is available via the launcher: `py -0p` lists `3.12` at `C:\Users\devas\AppData\Local\Programs\Python\Python312\python.exe` (Verified). Use it to match the Docker image and CI. The default `python` is 3.14.2, which is not the project target.
- `backend/requirements-dev.txt` exists (Verified): `-r requirements.txt`, `pytest==9.2.0`, `httpx==0.28.1`.

Steps (proposed; not yet run)
```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
python -m pytest -v
```

Acceptance criteria
- `pip install` exits 0 with no dependency conflict, or the exact conflict is recorded.
- `python -m pytest -v` collects 7 tests (1 in `test_recommendations.py`, 6 in `test_validation_errors.py`). Expected all pass, **unknown until run**.
- If any test fails, the failure is recorded with the cause. Production code is changed only if the failure shows a real defect and the owner approves it.
- The key regression result is confirmed or refuted by the tests: validation 422 responses contain no submitted secret, no `input`, no `ctx`.
- Results (versions installed, pass/fail counts, date) are written into Part C and the tracker is updated.
- No change to `requirements.txt`, CI, Dockerfile or application code.

After this: roadmap item 0.2 is now "No CI currently planned; run backend tests and frontend checks manually" (CircleCI removed 2026-11-24, see Part C). Candidate next tasks, none started and each needing owner approval: (0.8 is done, see Part C) 0.5 (transport-security decision), 0.7 (document the read-only IAM policy), 0.9 (result-heading fix).

---

## A4. Development roadmap

Each phase lists scope. Phase status: see A5. Items are proposals for owner review unless marked as confirmed requirements. Do not start a phase without step 1 to 3 of the workflow.

### Phase 0: Security, stability and testing baseline
Goal: a safe, tested base before adding features.
| # | Item | Status |
|---|---|---|
| 0.1 | Install dev dependencies in a venv and run the tests | **Done 2026-11-24: 7 passed** (Part C) |
| 0.2 | No CI currently planned; run backend tests and frontend checks manually (see "A2a. Manual checks") | **Decided 2026-11-24.** CircleCI removed, no replacement CI |
| 0.3 | Reproduce the original validation-error echo and confirm the fix | **Done 2026-11-24** (Part C, "Validation-error reproduction"). Reproduced in-process with FastAPI TestClient, not against a running server |
| 0.4 | Confirm server logs and tracebacks never contain secrets; catch `BotoCoreError` in `aws_recommendations` | **BotoCoreError handling implemented and tested 2026-11-24 (12 tests passed).** Audit: no confirmed credential exposure (Part C, "Logging and exception-handling security audit"). Hardening items L1 to L6 there are pending approval |
| 0.5 | Transport security for credentials (HTTPS or equivalent internal-network control). Decision needed on deployment model | Pending (decision needed) |
| 0.6 | Remove hard-coded IPs from `main.py` and `docker-compose.yml`; configuration via env | Pending |
| 0.7 | Document the exact read-only IAM policy (AWS) and roles (GCP) the tool needs | Pending |
| 0.8 | Frontend build/type-check run; add lock file, `npm ci` | **Done 2026-11-24:** `npm install` OK, `tsc --noEmit` exit 0, `next build` exit 0, `package-lock.json` created (Part C). Follow-up: Next.js security advisories (new risk 12), Dockerfile still ignores the lockfile |
| 0.9 | Fix result headings that read live form fields (AWS region, GCP project ID) | Pending (known issue) |
| 0.10 | Decide on keeping or removing unused pieces (PostgreSQL container, `aws_readonly.py`, demo `/api/recommendations`) | Decision needed |

### Phase 1: Infrastructure discovery
Goal: accurate read-only inventory of what exists.
- Extend discovery beyond today's checks (AWS: running EC2, EBS volumes, Elastic IPs, RDS instances; GCP: running Compute Engine VMs).
- Candidate additions (to be confirmed): AWS snapshots, load balancers, NAT gateways, S3, Lambda, multi-region scanning; GCP disks, Cloud SQL, load balancers, buckets, multi-project.
- A provider-neutral resource model (id, type, region, size/type, tags/labels, state, created, monthly cost if known).
- Clear scan coverage and permission-gap reporting (partly exists via `scan_status`).
- Acceptance: each resource type has a mocked-API test and a documented permission.

### Phase 2: Historical behaviour and utilisation analysis
Goal: understand how resources are really used.
- Historical metrics: AWS CloudWatch (CPU, network, disk, storage; memory only if the agent is installed), GCP Cloud Monitoring (same limits with Ops Agent). Choose lookback window and statistics (Decision needed).
- Billing history: previous months and per-service/resource trends (current code: month-to-date only).
- Handle missing data explicitly (no metric means "unknown", not "idle").
- API cost awareness: Cost Explorer and metric calls cost money; plan batching/caching (Decision needed on storage).
- Acceptance: deterministic summaries (average, peak, percentiles) per resource, with data-quality flags, tested with mocked responses.

### Phase 3: Workload context collection
Goal: let users explain what each workload is for.
- Form/API for purpose, criticality, schedule, performance and availability requirements, constraints (compliance, region), per resource or group.
- Storage location for this context (Decision needed: database, file, session only).
- Context becomes an input to the recommendation engine and is shown in reports.
- Acceptance: validated schema, tests, no secrets stored in context.

### Phase 4: Hybrid recommendation engine
Goal: evidence-based recommendations: deterministic rules/calculations plus AI-written explanations.
- Deterministic layer: rules and savings calculations from real pricing and usage data (pricing source Decision needed). Every number traceable to data.
- AI layer: explains and proposes alternatives **only from supplied evidence**; must not invent figures; output labelled as AI-assisted. Provider, hosting, data-privacy rules: Decision needed.
- Each recommendation carries: evidence, confidence, risk, assumptions, estimated saving (or "not calculable"), and a manual action suggestion. **No automatic changes, ever.**
- Acceptance: golden-data tests for the deterministic layer; AI output validated against the evidence; prompt/response handling never includes credentials.

### Phase 5: Interactive dashboard and downloadable reports
Goal: usable results for people.
- Dashboard from the frontend audit proposals (Part B, F7): overview with spend, previous-month comparison, trends, top services, prioritised recommendations, filtering, per-resource detail.
- Shared components replacing the duplicated AWS/GCP dashboards; typed API client; accessibility fixes.
- Downloadable reports (formats Decision needed) including evidence and assumptions.
- Acceptance: component tests, browser verification, report content verified against source data.

---

## A5. Project progress tracker (evidence-based, as of 2026-11-24)

### Completed (evidence in Part C)
| Work | Evidence |
|---|---|
| Read-only backend audit documented | Part B sections 1 to 14 |
| Read-only frontend audit documented | Part B F1 to F9 |
| Frontend Phase 1: provider-scoped results (stale AWS/GCP data fix), Azure marked unavailable, AWS secret cleared after each attempt | `git diff` review; static review only |
| Frontend Phase 2: provider selection guard in code, safe API error messages (`apiErrorMessage`, `readJson`), CSS line-ending cleanup | `git diff --check` clean; static review only |
| Backend: custom `RequestValidationError` handler (returns only `loc`, generic `msg`, `type`) in `main.py` | `git diff`; `py_compile` syntax check passed; **not executed** |
| Backend: regression test file `backend/tests/test_validation_errors.py` (6 tests) written | file exists; **not executed** |
| `backend/requirements-dev.txt` created (`pytest==9.2.0`, `httpx==0.28.1`) | file exists (Verified by reading it) |

### In progress
- **(Superseded 2026-11-24, see "Phase 0.1 retry" in Part C: the install and test run have since succeeded, 7 passed.)** Original note: **Development dependency setup: file created only.** The requirements file exists, but **nothing is installed from it and no test has been run** (checked: `fastapi` and `httpx` are not importable in the default Python; `backend/.venv` does not exist). The install-and-run step is the NEXT ACTION. It was attempted and **blocked** (venv `backend/.venv` now exists, empty of project packages; `pip.exe` blocked by Application Control; see Part C). Do not treat the test setup as complete.

### Pending
Roadmap Phases 0 (remaining items), 1, 2, 3, 4, 5 as listed in A4. Real cost savings estimates. Persistence layer decision.

### Unverified functionality (nothing below has been executed)
- The whole frontend: **compiled on 2026-11-24** (`tsc --noEmit` exit 0, `next build` exit 0; Part C), but never linted (no ESLint) and never run in a browser. Behaviour of the frontend fixes is therefore still unverified at runtime.
- The backend validation handler and its 6 tests: never run. The claim that the default FastAPI 422 echoed `input` was first based on source reading; it has since been **reproduced in-process** with the installed versions (Part C, "Validation-error reproduction"). It has not been tested against a running server or Docker container.
- Existing AWS and GCP endpoints against real accounts: never exercised in this audit. Temporary AWS credentials (ASIA key plus session token) were added on 2026-11-26 and are verified only with mocked boto3 sessions (Part C, "AWS temporary (STS) credential support").
- Docker Compose startup: not run.
- Whether server logs contain credential values: audited 2026-11-24 (static review plus a local loopback experiment); no exposure found under the current configuration (Part C). Not tested in Docker or with real cloud SDK errors.
- Environment note: the default Python (3.14.2) currently has `pytest 9.1.1` and `boto3 1.42.51` installed globally (not by this project, not matching the pinned `boto3==1.40.42`); `fastapi` and `httpx` are absent. Earlier statements in Part C that "pytest/boto3 are not installed" refer to the project's pinned environment and should be read with this note.

### Known risks and limitations
1. Credentials travel in request bodies, three times per analysis, over plain HTTP in the current compose configuration (Verified in code/config). Decision needed on transport security.
2. No authentication or rate limiting on the API (Verified). Acceptable only if the deployment is strictly internal; **Decision needed**.
3. Hard-coded IP addresses in `docker-compose.yml` and `main.py`. Running compose unmodified points the UI at a remote IP.
4. Scanning covers one AWS region and a small set of resource types; GCP is inventory only; no savings are calculated for real findings (`estimated_monthly_saving` is always `null`).
5. No historical metrics beyond a 7-day EC2 CPU check; no memory data.
6. (Updated 2026-11-24) `aws_recommendations` now handles `BotoCoreError` with a generic 502 (Part C, "BotoCoreError handling"). Other broad handlers and the absence of a global exception handler remain as audited.
7. Result headings for AWS region / GCP project use live form fields (can disagree with displayed data).
8. Duplicated AWS/GCP dashboard code; no typed API client; accessibility gaps (Part B, F3, F4).
9. PostgreSQL container and SQLAlchemy/psycopg dependencies are unused; no models or migrations.
10. **No CI.** CircleCI was removed on 2026-11-24 and no replacement is planned, so no automated checks run on repository changes. Backend tests and the frontend build/type-check must be run manually (A2a). The frontend compiled successfully once on 2026-11-24 but has never been run in a browser.
11. Mixed line endings can reappear (`.gitattributes` absent); working-copy files are CRLF, repository index is LF.
12. **Known vulnerabilities in the pinned Next.js 15.5.4** (frontend). `npm install` printed a deprecation warning for `next@15.5.4` ("This version has a security vulnerability", CVE-2025-66478) and `npm audit` reports 3 vulnerabilities (1 critical in `next`, 2 high in transitive `postcss` and `sharp`), many advisories covering Server Actions, middleware, image optimizer, RSC and caching. npm suggests `next@15.5.29` (non-major). Not applied: dependency versions were out of scope. Which advisories apply to this app (it uses no Server Actions or middleware or next/image, see `page.tsx`) has not been analysed. Upgrade decision needed. **RESOLVED 2026-11-24:** `next` upgraded to 15.5.29, `sharp` refreshed to 0.35.5 (lockfile only) and `postcss` overridden to 8.5.33; `npm audit` reports 0 vulnerabilities, `tsc` and `next build` exit 0 (Part C, "Frontend dependency security update: results"). The deployed VM version and any rebuilt image are not updated by this change; the Docker image still uses `npm install` without the lockfile. **Update:** the Dockerfile now uses the lockfile with `npm ci` and `frontend/.dockerignore` exists (Part C, "Frontend Docker build improvements"); no Docker image has been built yet, so this is untested. **Update 2026-11-26:** the frontend image was built successfully with `npm ci` and the lockfile (Part C, "Frontend Docker build and verification results"); Compose integration and backend connectivity are still untested.

### Update 2026-11-24: CircleCI removal
`.circleci/config.yml` and the `.circleci/` directory were deleted from the working tree (verified by filesystem check; Git was not used, so whether the deletion shows as a tracked change was not checked). No CI platform is configured in the repository now. Decision recorded: **no replacement CI is planned.**

### Working-tree status (git, read-only check on 2026-11-24)
Modified: `backend/app/main.py`, `frontend/app/globals.css`, `frontend/app/page.tsx`. Untracked: `backend/requirements-dev.txt`, `backend/tests/test_validation_errors.py`, `document/claude.md`. Nothing committed, pushed or deployed by this work. Last existing commit: `6deed97 Style cloud cost optimization landing page`. Other documentation: `README.md` only (it still describes a SaaS MVP with cross-account roles and an approval workflow; not updated, see below).

---

## A6. Superseded statements (Part B and README vs confirmed direction)

| Earlier statement | Where | Current position |
|---|---|---|
| "SaaS MVP", multi-tenancy, login as roadmap items | README, Part B sections 1, 2, 12, F7 | Project is an **internal tool**. Multi-tenancy and SaaS onboarding are not requirements. Login is a Decision needed. |
| "AWS onboarding via read-only cross-account IAM role" is a goal; P0 recommendation to replace access keys with `sts:AssumeRole` | README, Part B sections 1, 12 | **Superseded.** Access key + secret (AWS) and service-account JSON (GCP) are the confirmed onboarding method. Role assumption is optional future work. |
| "Approval workflow before any future automated action" | README, Part B sections 1, 11, 12 | **Superseded for now.** The tool never modifies infrastructure, so there are no automated actions to approve. Revisit only if the owner changes the requirement. |
| "Terraform planned" | README, Part B | Not a requirement. Treat as Decision needed. |
| "Only demo-data test exists" / "no custom exception handlers" | Part B sections 9, 10 | Out of date after the validation-handler fix and the added test file (Part C). |
| Frontend audit findings F2.1 (stale results), Azure selectable, AWS secret not cleared, raw `detail` rendering, `.back-button` etc. | Part B F2 to F4 | Fixed in the frontend phases (Part C), statically reviewed only. |
| Phase numbering "Frontend Fixes: Phase 1/2" in Part C | Part C | These are history labels, unrelated to roadmap Phases 0 to 5 above. |

---

# PART B: AUDIT BASELINE (preserved verbatim; written 2026-11-24 before the fixes in Part C)
# Cloud Cost Optimization: Technical Knowledge Document

Audit date: 2026-11-24. Method: read-only review of every source, config and CI file in the repo, plus `git log`. Nothing was executed, installed or modified, so runtime behaviour is **not verified** (marked "Needs confirmation" where relevant).

Status legend: **Implemented** (code exists and is wired up), **Partial**, **Planned** (only stated in README/comments), **Missing**.

---

## 1. Project overview and business objective

A SaaS MVP that helps teams see what they spend on cloud and find resources worth reviewing. The README lists these MVP goals:

| README goal | Actual status (verified in code) |
|---|---|
| AWS onboarding via read-only cross-account IAM role | **Missing.** Code asks for a raw Access Key ID and Secret Access Key. No `sts:AssumeRole`. |
| AWS cost dashboard | **Implemented** (month-to-date, by service and daily, via Cost Explorer). |
| Resource inventory | **Partial.** Only running EC2, EBS volumes, Elastic IPs, RDS (AWS) and running VMs (GCP). No stored inventory page. |
| Optimization recommendations | **Partial.** 4 AWS checks, 1 GCP check. |
| Estimated monthly savings | **Missing for real scans.** Every real finding returns `estimated_monthly_saving: null`. Only the unused demo endpoint has numbers (hard-coded INR). |
| Approval workflow before automated actions | **Missing.** No code at all. |

Beyond the README, the code also implements GCP support (connect, billing via BigQuery export, Compute Engine inventory) and an Azure placeholder form (disabled button).

## 2. Problem statement and proposed solution

Problem: cloud bills are opaque and idle or orphaned resources keep costing money.
Solution as built: a user enters credentials in a web form. The backend calls the cloud provider's read-only APIs and returns (a) month-to-date spend by service and day, and (b) a list of resources to review, with suggested human actions. No changes are made to the cloud account.

Intended users (inferred, needs confirmation with lead): engineering/FinOps/platform teams at small and mid-size companies. The demo recommendations use INR and the default AWS region is `ap-south-1`, which suggests an India-based target market.

## 3. Architecture and technology stack

```
Browser (Next.js SPA, one page)
   │  POST JSON incl. credentials  (plain HTTP in the current deployment config)
   ▼
FastAPI backend  (/api/*)  ── stateless, no DB access
   │ boto3 (AWS)                 │ google-auth / google-cloud-* (GCP)
   ▼                             ▼
AWS: STS, Cost Explorer, EC2,    GCP: OAuth token refresh, BigQuery
CloudWatch, RDS                  (billing export), Compute Engine

PostgreSQL 16  ── started by docker-compose but NOT used by any code
```

| Layer | Technology | Version (pinned) |
|---|---|---|
| Frontend | Next.js (App Router), React, TypeScript | next 15.5.4, react 19.1.1, TS 5.9.2 |
| Backend | FastAPI, Uvicorn, Pydantic | fastapi 0.117.1, uvicorn 0.36.0 |
| AWS SDK | boto3 | 1.40.42 |
| GCP SDK | google-auth, google-cloud-compute, google-cloud-bigquery | 2.40.3 / 1.38.0 / 3.35.1 |
| DB (unused) | PostgreSQL, SQLAlchemy, psycopg, pydantic-settings | pg 16-alpine, sqlalchemy 2.0.43, psycopg 3.2.10, pydantic-settings 2.10.1 |
| Runtime | Python 3.12-slim, Node 22-alpine | |
| Local orchestration | Docker Compose | |
| CI | None. CircleCI was used when this audit was written and was removed on 2026-11-24; no replacement planned (Part C) | |
| IaC | Terraform | **Planned only.** No `.tf` files. |

## 4. Repository structure

```
.
├── README.md                    Project goals, run instructions
├── docker-compose.yml           postgres + backend + frontend
├── .env.example                 Sample env (NOT read by docker-compose; see §8)
├── .gitignore                   Ignores node_modules, .next, __pycache__, .env*, .venv
├── .circleci/config.yml         2 jobs: backend syntax check, frontend build   [REMOVED 2026-11-24 with the whole .circleci/ directory]
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py              FastAPI app, CORS, mounts router at /api
│   │   ├── api/routes.py        ALL endpoints and AWS/GCP logic (~330 lines)
│   │   └── services/
│   │       ├── recommendations.py   Hard-coded demo data
│   │       └── aws_readonly.py      Two boto3 client helpers (unused)
│   └── tests/test_recommendations.py   Single test, demo data only
├── frontend/
│   ├── Dockerfile, package.json, tsconfig.json, next.config.ts
│   └── app/
│       ├── layout.tsx           Root layout and metadata
│       ├── page.tsx             Entire UI (~20 KB, one component)
│       └── globals.css          All styling
└── document/claude.md           This file
```

Not present: Terraform, DB models/migrations, auth, `.dockerignore`, frontend tests, lint config, lock files (`package-lock.json`, Python lock).

## 5. Component-wise explanation

### 5.1 `backend/app/main.py`
Creates the FastAPI app (title "Cloud Cost Optimization API", v0.1.0). Adds CORS with allowed origins: `localhost:3000`, `127.0.0.1:3000`, a **hard-coded IP** `http://34.47.220.204:3000`, plus anything in the `CORS_ORIGINS` env var (comma separated). Methods GET/POST/OPTIONS. Mounts the router under `/api`. Root `/` returns name and version.

### 5.2 `backend/app/api/routes.py` (core of the system)
All logic lives here. Credentials arrive in each request body; nothing is stored.

| Endpoint | Behaviour | Status |
|---|---|---|
| `GET /api/health` | `{"status":"ok"}` | Implemented |
| `POST /api/cloud/aws/connect` | Builds a boto3 session from the posted keys, calls `sts:GetCallerIdentity`, returns account id, ARN, region. 401 on failure. | Implemented |
| `POST /api/cloud/aws/costs` | Cost Explorer `get_cost_and_usage`: monthly grouped by SERVICE and daily total, `UnblendedCost`, 1st of month to today (end exclusive). Drops near-zero services, sorts by absolute amount. Total is the sum of rounded service amounts. | Implemented |
| `POST /api/cloud/aws/recommendations` | See below. | Partial |
| `GET /api/recommendations` | Returns demo list, `currency: INR`, `demo: true`. Not called by the frontend. | Demo only |
| `POST /api/cloud/gcp/connect` | Builds credentials from a service account JSON (dict or string) or Application Default Credentials, refreshes the token. | Implemented |
| `POST /api/cloud/gcp/costs` | Requires a `billing_export_table` (`project.dataset.table`). Runs two BigQuery queries (by service, by day) for month-to-date, including credits. | Implemented |
| `POST /api/cloud/gcp/recommendations` | Lists RUNNING Compute Engine instances through `aggregated_list`; every VM becomes a "review" finding. | Partial (inventory only) |

AWS recommendation checks (single region, the one in the request):
1. **EC2 low CPU**: running instances with CloudWatch `CPUUtilization` average < 5% over 7 days (needs at least 24 hourly datapoints). Risk "medium".
2. **Unattached EBS**: volumes in state `available`. Risk "medium".
3. **Unassociated Elastic IP**: addresses without `AssociationId`. Risk "low".
4. **RDS review**: every `available` DB instance is listed regardless of utilisation (no metrics checked). Risk "medium".

Response shape: `findings[]`, `scan_status[]`, `supported_checks[]`, `note`. `estimated_monthly_saving` is always `null`.

Error handling: `handle_aws_error` maps AccessDenied-type codes to 403 and other ClientErrors to 400 (cost endpoint only). The recommendations endpoint swallows permission errors into `scan_status`. GCP endpoints catch bare `Exception` and return a generic 400/401.

### 5.3 `backend/app/services/recommendations.py`
`generate_demo_recommendations()` returns three static items (EC2, EBS, snapshot) with fake savings in INR. Comment says AWS discovery will replace it.

### 5.4 `backend/app/services/aws_readonly.py`
Two helpers (`get_cost_explorer_client`, `get_ec2_client`) using the default credential chain. **Not imported anywhere.** It is the intended place for the future assume-role integration (docstring says so).

### 5.5 `frontend/app/page.tsx`
One client component with a 3-step wizard (0 landing, 1 pick provider, 2 connect).
- AWS: form for access key, secret, region. `connectAWS()` calls `/connect`, then `/costs` and `/recommendations` in parallel. Renders totals, daily bar chart, per-service bars (pure CSS, no chart library), findings and scan coverage.
- GCP: project id, optional billing table, optional pasted service-account JSON (validated client-side, cleared after the request). Same flow.
- Azure: static form with a disabled button. **Not implemented.**
- `API` base = `NEXT_PUBLIC_API_URL` or `http://localhost:8000`, plus `/api`.
- AWS and GCP dashboards are duplicated JSX with small differences.
- `money()` always formats with the `en-US` locale.
- Credentials are held in React state. The AWS secret is **not** cleared after use (GCP key is).

### 5.6 Tests and CI
- `backend/tests/test_recommendations.py`: one test on demo data. `pytest` is not in `requirements.txt`, and CI does not run tests.
- CI: `pip install -r requirements.txt` + `python -m compileall -q app` (syntax only), and `npm install` + `npm run build`.

## 6. End-to-end flow (as implemented)

1. User opens `:3000`, clicks Get started, selects AWS, enters keys and region.
2. Browser POSTs `{access_key_id, secret_access_key, region}` to `/api/cloud/aws/connect`. Backend validates through STS.
3. Browser POSTs the same credentials again to `/costs` and `/recommendations` (in parallel).
4. Backend creates a new boto3 session per request and calls AWS. Results are returned as JSON; nothing is persisted or cached.
5. UI renders charts and finding cards. GCP follows the same shape with the GCP payload.

Credentials are therefore sent 3 times per analysis. The database is never touched.

## 7. Cloud services and integrations

| Provider | API | Used for | Permissions needed (derived from code) |
|---|---|---|---|
| AWS | STS | identity check | none (GetCallerIdentity) |
| AWS | Cost Explorer (`us-east-1`) | spend | `ce:GetCostAndUsage` |
| AWS | EC2 | instances, volumes, addresses | `ec2:DescribeInstances`, `DescribeVolumes`, `DescribeAddresses` |
| AWS | CloudWatch | CPU metrics | `cloudwatch:GetMetricStatistics` |
| AWS | RDS | DB list | `rds:DescribeDBInstances` |
| GCP | OAuth / ADC | auth | n/a |
| GCP | BigQuery | billing export query | BigQuery Job User + Data Viewer |
| GCP | Compute Engine | VM list | `compute.instances.list` |
| Azure | none | placeholder UI | n/a |

Note: Cost Explorer API calls are billed by AWS (about $0.01 per request), and this app makes 2 per analysis.

## 8. Configuration and environment

| Variable | Where | Purpose | Notes |
|---|---|---|---|
| `DATABASE_URL` | compose (backend) | Postgres URL | Set but **never read** by code |
| `AWS_REGION` | compose (backend) | default region | **Never read** by code |
| `CORS_ORIGINS` | compose (backend) | extra CORS origins | Read in `main.py`. Compose value is hard-coded to IP `34.93.14.133` |
| `NEXT_PUBLIC_API_URL` | compose build arg + env | API base URL for browser | Baked in at build time. Compose hard-codes `http://34.93.14.133:8000` |
| `POSTGRES_DB/USER/PASSWORD` | `.env.example` | sample DB creds | Compose does not read `.env.example`; it uses inline literals (`cloudcost` for all). |

Values for the dev DB password are the literal defaults in `docker-compose.yml`. They are weak, local-only values; not reproduced here beyond that statement.

**Important:** `docker-compose.yml` is currently configured for one specific deployed VM (IP `34.93.14.133`). Running it unmodified on your laptop will build a frontend that calls that remote IP instead of `localhost:8000`. See §9.

## 9. Local development and testing

Prerequisites: Docker + Docker Compose; or Python 3.12 and Node 22 for non-Docker runs. AWS/GCP credentials with read-only access for real data (use a throwaway test account).

**Docker (per README):** `docker compose up --build`. Before this, edit `NEXT_PUBLIC_API_URL` (both the build arg and env) to `http://localhost:8000` in a local, uncommitted override, otherwise the UI calls the remote IP. CORS already allows `localhost:3000`.
URLs: frontend :3000, API :8000, docs :8000/docs, Postgres :5432.

**Without Docker (commands derived from the Dockerfiles; not executed):**
- Backend: `cd backend; python -m venv .venv; pip install -r requirements.txt; uvicorn app.main:app --reload --port 8000`
- Frontend: `cd frontend; npm install; set NEXT_PUBLIC_API_URL=http://localhost:8000; npm run dev`

**Tests:** `pip install pytest; cd backend; pytest` (needs confirmation: pytest not pinned, and imports of `app` require running from `backend/`). Only demo-data test exists.

**Debugging tips:** use `/docs` Swagger UI to call endpoints directly. Check `docker compose logs backend`. A CORS error in the browser usually means the origin is missing from `CORS_ORIGINS`. Billing data can lag by up to ~24h, so empty cost results are not necessarily a bug.

## 10. Security considerations and known limitations

Highest risk first:

1. **Raw long-lived AWS keys and GCP private keys are submitted through the browser to the API**, contradicting the README ("cross-account read-only role"; `.env.example`: "Do not put AWS access keys"). Also posted 3 times per analysis.
2. **No transport security.** Deployed config uses `http://` for API and UI. The UI itself warns that keys can be intercepted over HTTP.
3. **No authentication/authorization or rate limiting.** Anyone who can reach the API can use it as a proxy to test stolen credentials (credential-validation oracle) and trigger billed Cost Explorer calls.
4. **User-supplied BigQuery table ID is interpolated into SQL** (`f"`{table}`"`). Only a 3-part split check exists, and backticks in the input are not rejected. Needs hardening (strict regex). Impact is limited by the caller's own credentials, but it is still unsafe input handling.
5. **Hard-coded IPs** in `main.py` (CORS) and `docker-compose.yml`. Leaks infrastructure details and breaks portability.
6. **Detailed secret handling:** AWS secret stays in browser state after use; backend does not log credentials (no logging at all found), but no log-redaction policy exists.
7. **Broad exception handling** on GCP routes hides root causes and misreports errors (e.g. 401 for any failure).
8. DB container publishes port 5432 to the host with a trivial password.
9. No dependency/lock files, no image scanning, backend container runs as root, `npm install` instead of `npm ci`.
10. `.gitignore` excludes `.env*` (good). No secrets were found in the repo files reviewed.

Functional limitations: single region per AWS scan; no pagination for `describe_addresses`; CPU check makes one CloudWatch call per instance (N+1, sequential) and creates a new CloudWatch client per instance; sync endpoints block worker threads on slow scans; GCP/AWS cost totals are month-to-date only; AWS total is recomputed from rounded values; no multi-account, no history, no snapshots/NAT/idle LB/S3 checks.

## 11. Implemented vs planned

| Capability | State |
|---|---|
| AWS cost dashboard (keys) | Implemented |
| GCP cost dashboard (BigQuery export) | Implemented |
| AWS: 4 checks | Implemented (RDS check is inventory only) |
| GCP: VM inventory | Partial |
| Azure | Placeholder UI only |
| Cross-account IAM role onboarding | Planned (README, comments), missing in code |
| PostgreSQL persistence (accounts, scans, history) | Planned; container only, no models |
| Dollar savings estimates | Missing (demo numbers only) |
| Approval workflow / automated actions | Planned; nothing built |
| Terraform | Planned; nothing built |
| User login / multi-tenancy | Missing (not mentioned in README) |
| Automated tests beyond demo data | Missing |

## 12. Prioritised improvement roadmap

**P0 (security and correctness)**
1. Replace access-key input with `sts:AssumeRole` into a customer read-only role using an ExternalId; supply a CloudFormation/Terraform onboarding template. Use `aws_readonly.py` as the home for this.
2. Enable HTTPS (reverse proxy / load balancer) and stop sending secrets from the browser; at minimum send credentials once and exchange for a short-lived server session.
3. Add authentication and rate limiting before any public exposure.
4. Validate the BigQuery table ID with a strict regex; narrow `except Exception` blocks.
5. Remove hard-coded IPs; drive CORS and API URL solely from env/config.

**P1 (product value)**
6. Add real savings estimates (AWS Pricing API or Cost Explorer rightsizing / `get_rightsizing_recommendation`, EBS price per GiB, EIP hourly price).
7. Persist accounts, scans and findings in PostgreSQL (SQLAlchemy models plus Alembic migrations), or remove the Postgres container until needed.
8. Add the approval workflow data model (finding → proposed action → approve/reject → audit log) before any mutating code exists.
9. Add RDS CloudWatch metrics so the RDS check reflects real idleness; add more checks (old snapshots, idle load balancers, NAT gateways, S3 lifecycle).

**P2 (quality and scale)**
10. Split `routes.py` into per-provider modules and `page.tsx` into components (the AWS/GCP dashboards are duplicated); remove unused demo endpoint when replaced.
11. Scan all enabled regions concurrently, use background jobs/caching (Cost Explorer costs money per call).
12. CI: run pytest with mocked AWS (moto/stubber), add lint (ruff, eslint), type checks, lockfiles, `npm ci`, image scan; add `.dockerignore`; run containers as non-root.
13. Fix compose to use env files rather than hard-coded values; do not publish 5432 externally.

## 13. Development guidelines and precautions

- Keep the "no AWS/GCP mutations" rule. Any future delete/stop action must sit behind the approval workflow and a separate, explicitly scoped IAM role.
- Never log or persist request bodies on the cloud endpoints (they contain credentials). Use test accounts only.
- Be careful with local runs: unmodified compose targets a real VM IP, and every AWS analysis incurs Cost Explorer API charges.
- Do not commit `.env` files. Do not paste real keys into Swagger/issues.
- Add tests with mocked cloud clients, never against production accounts.
- Update this document when behaviour changes, and keep the status labels (Implemented / Partial / Planned / Missing) honest.

## 14. Items needing confirmation with the lead

1. Is the key-based onboarding a temporary shortcut? What is the deadline for the assume-role design?
2. Who are the target users, and is multi-tenancy / login in MVP scope? Is GCP and Azure in MVP scope (README says AWS only)?
3. What should Postgres store, and is the team choosing an ORM/migrations tool (SQLAlchemy is a dependency)?
4. How are savings to be calculated (Pricing API, Cost Explorer rightsizing, own model), and in which currency (demo uses INR, dashboards show provider currency)?
5. What is the deployment target (the repo references IPs `34.93.14.133` and `34.47.220.204`; are both live, and who owns them?)?
6. Scope and design of the approval workflow and who approves.
7. Is CircleCI the permanent CI? Should tests run in CI? [Resolved 2026-11-24: CircleCI was removed and no replacement CI is planned; see Part C.]
8. Is Terraform meant for the product's own infra, the customer onboarding role, or both?


---

# Frontend Architecture and UX Audit

Audit date: 2026-11-24. Read-only review of `frontend/` (all 8 source/config files, including all 115 lines of `globals.css` via targeted inspection). The app was **not run**; everything below is from reading source. Runtime/visual behaviour (rendering, responsiveness, real timings) needs confirmation in a browser.

Status legend as in the rest of this document: **Implemented**, **Partial**, **Planned**, **Missing**. Anything under "Proposed" does not exist.

## F1. Existing frontend architecture

- Next.js 15.5.4 App Router, React 19.1.1, TypeScript 5.9.2 (strict mode on). Runtime dependencies are only `next`, `react`, `react-dom`. No UI kit, chart library, data-fetching library, form library, linter or test runner.
- **One route (`/`)**, **one component (`Home` in `app/page.tsx`)**, no `components/`, `lib/`, `hooks/` or `types/` folders. No client-side router use, no API routes, no server components beyond the layout.
- All state is local `useState` (14 hooks). No context, store or URL state. Nothing is persisted; a refresh loses everything.
- Styling: one global stylesheet (`globals.css`, 115 lines, plain class names, hard-coded hex colours, no CSS variables, Arial font stack). Page widths are driven by `.setup-card { max-width: 760px }`.
- Data access: raw `fetch` calls inside event handlers. Base URL = `process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"` + `/api`. The value is **inlined at build time** (compose passes it as a build arg and the Dockerfile sets it before `npm run build`), so changing it requires a rebuild.

### File responsibilities

| File | Responsibility |
|---|---|
| `app/layout.tsx` | Root HTML shell, imports `globals.css`, sets title "Cloud Cost Optimizer" and a one-line description. |
| `app/page.tsx` (~20 KB) | Everything else: types, API calls, wizard state, form UIs, cost charts, findings list, Azure placeholder. |
| `app/globals.css` | All styles: wizard card, hero, provider tiles, forms, bar charts, finding cards, two responsive blocks (`max-width: 600px` and `650px`). Note the 600px block appears twice (lines 42 and 83). |
| `package.json` | Scripts `dev`, `build`, `start` only. No `lint`, `test`, `typecheck`. |
| `tsconfig.json` | Strict TS, `noEmit`, bundler resolution. |
| `next.config.ts` | Empty config (no security headers, no `output: "standalone"`, no image/domain config). |
| `Dockerfile` | `node:22-alpine`, `npm install`, `npm run build`, `npm start` (single stage, no `.dockerignore`, no lockfile). |

### Logical sections inside `page.tsx`

| Section (approx.) | What it does |
|---|---|
| Types (`CostData`, `Finding`, `ScanData`, ...) | Hand-written mirrors of backend JSON. Not generated or runtime-validated; responses are cast with `as`. |
| `connectAWS()` | Resets state, POSTs `/cloud/aws/connect`, then POSTs `/costs` and `/recommendations` in parallel with the same credentials. |
| `connectGCP()` | Parses pasted service-account JSON client-side, same 3-call pattern against `/cloud/gcp/*`; clears the key field in `finally`. |
| `money()` | `Intl.NumberFormat("en-US", currency)` with a fallback. |
| `maxServiceCost`, `maxDailyCost`, `maxBarCost` | Scale factors for CSS bars (`maxBarCost` is computed but never used). |
| Step 0 (landing) | Hero, 3 feature blurbs, AWS/GCP chips, "Get started". |
| Step 1 (select cloud) | Three tiles: AWS, GCP, Azure. |
| Step 2 (connect) | Provider-specific form + results inline below the form. AWS and GCP result blocks are near-duplicates. Azure shows a static form with a disabled button. |

## F2. User journey (as coded)

1. **Landing (step 0).** Marketing hero and "Get started". The 3-dot step indicator already shows and highlights "1" here.
2. **Select cloud (step 1).** Tiles for AWS, GCP, **Azure (selectable even though it is not functional)**. "Continue to connect" is disabled until a tile is chosen.
3. **Connect (step 2).**
   - *AWS:* Access Key ID, Secret Access Key (password field), Region (free text, default `ap-south-1`). Button enabled when all three are non-empty. No format or region validation on the client.
   - *GCP:* Project ID (button enabled at 3+ characters), optional BigQuery billing table, optional pasted service-account JSON (validated client-side for being a JSON object with `type: "service_account"`). A warning explains that HTTP is unsafe for keys.
   - *Azure:* four inputs with no handlers; button permanently disabled ("coming soon").
4. **Loading.** The button label changes ("Exploring AWS account..."), plus an AWS-only note about large accounts. No skeletons or progress per request. Cost and scan requests run in parallel, so the page appears only once both finish (each section appears when its own state is set, but both are set only after both `await`s complete).
5. **Results (inline under the form, same card).** Cost total, daily bar chart, per-service bars, "Optimization findings" with count cards, finding cards, scan coverage list.
6. **Errors.** Connect failure: message text from `detail`. Cost or scan failure: appended into a single `costError` string. Network/parse failure: generic message.
7. **Switching providers.** "← Back" returns to step 1; the user picks another tile and continues. There is no way to keep both accounts, compare, or reconnect without re-entering credentials.

### Confusing interactions, unnecessary steps, gaps

1. **Stale cross-provider data (verified in code).** `costs`, `scan`, `message`, `costError` and `accountId` are shared by both providers and are only reset when a connect button is clicked. After analysing AWS, clicking Back and choosing GCP renders the AWS numbers under the heading "GCP Cost Overview" (the GCP block renders when `costs` is truthy). Needs browser confirmation, but the conditions in the code are unambiguous.
2. Three clicks (Get started, pick cloud, Continue) before any useful input. Step 1 and step 2 could be one screen.
3. Azure is selectable and leads to a form that cannot submit.
4. Credentials are not remembered, and every analysis requires re-entering them. There is no "refresh", no saved account, no scan history.
5. The results render **inside the 760px onboarding card** under the form, so there is no real dashboard layout, no navigation and no way to return to results after leaving the page.
6. Cost and scan failures are merged into one red string in the "cost" error state, so users cannot tell which part failed.
7. AWS region is free text although the backend scans only that single region; the UI does not say that resources in other regions are not scanned (it does say "Resource scan for region X").
8. No cancel/timeout for long scans. `fetch` has no `AbortController`.
9. `estimated_monthly_saving` UI branch exists but the backend always returns `null`, so users always see "Saving estimate not yet calculated" on every card.

## F3. UI/UX and design audit

**Looks reasonable (from CSS/markup):**
- Consistent, restrained palette (navy `#172033`, greys, one blue for bars), rounded cards, consistent primary button.
- Clear copy that avoids overclaiming ("not live metering", "does not guarantee fully optimized").
- Risk badge on findings, "Suggested action" on each finding, scan-coverage list. Honest empty states.
- Inputs are wrapped by `<label>`, giving them accessible names. Password field used for the AWS secret.
- Responsive blocks exist and the daily chart scrolls horizontally (`overflow-x: auto`).

**Needs improvement:**

| Area | Observation |
|---|---|
| Information hierarchy | Everything is a vertical stack in one narrow card. Total spend, trend, services, findings have equal visual weight. Findings (the action items) sit below long charts. |
| Navigation | None after onboarding. No header, sidebar, account switcher, or links. Only step dots (non-clickable `span`s). |
| Dashboard layout | No KPI row, no multi-column grid, no comparison. Width capped at 760px wastes desktop space. |
| Cost charts | Hand-built CSS bars. Daily chart has no y-axis, no values, labels show only the 2-digit day (tiny 10px text), tooltip only via `title` (not touch/keyboard friendly). Service list shows all services unbounded (no "top N + other"; `maxBarCost` suggests a top-8 view was intended but is unused). Negative amounts (credits) are shown with a bar of absolute length and no sign cue. No forecast or comparison to last month. |
| Recommendation cards | No sorting, filtering, grouping by service/risk, no total count by risk, no link to the resource in the cloud console, no copyable resource id. Cards are keyed by `service-id`, which can collide if the same id repeats (e.g. EBS and EC2 both listed under one service name are fine, duplicates within a service are not expected but not guarded). |
| Risk styling | `.risk-low` and `.risk-medium` are styled; **no `.risk-high` style exists** (a "high" risk would render in default grey, looking *less* severe). Backend currently emits only low and medium. |
| Forms and validation | No inline errors, no pattern checks (AWS key format, region list, GCP project id pattern, billing table format). Region should be a select. GCP key is a pasted textarea (error-prone) with no file upload. AWS secret is not cleared after use. |
| Typography/spacing | Arial only; many 10-12px texts (`.daily-chart-item small` 10px, `.hero-footnote` 11px, `.risk` 11px, `.security-note` 12px) are small and low-contrast grey (`#697386`/`#8a93a3` on white; the lighter grey is likely below WCAG AA 4.5:1, needs a contrast tool to confirm). |
| Loading feedback | Button text only. No skeletons, no spinner, no per-section progress, no `aria-busy`. |
| Success feedback | Plain paragraph "Connected successfully." No timestamp ("data as of"), no refresh. |
| Error feedback | Text-only, no retry action, no differentiation of permission errors (which the backend explains well) from outages. |
| Responsive | Two media blocks at 600/650px exist. The hero/feature area and provider tiles use grids. The wide cost rows and finding cards were not visually verified. |
| Accessibility | Pros: labels, `aria-live` on cost dashboard, `role="img"` + aria-label on daily chart. Gaps: chart has no text alternative or data table; no visible `:focus-visible` styles for buttons/tiles (only input border colour changes and `outline: none` is set on inputs, so focus indication on inputs is a 1px border change only); provider tiles are buttons without `aria-pressed`/radio semantics; step indicator has no `aria-current`; error messages have no `role="alert"`; the Azure inputs have no handlers; decorative glyphs (`↗`, `⌁`) rely on `aria-hidden` only for the orb. Landmark structure: a single `<main>`, no `<header>`/`<nav>`. |
| Consistency | AWS block and GCP block differ slightly (AWS uses `maxDailyCost` variables, GCP recomputes `Math.max` inline per bar item; GCP findings lack the savings branch; copy differs). |
| Branding | Title "Cloud Cost Optimizer"; README says "Cloud Cost Optimization". No logo/favicon/metadata beyond title. |

## F4. Code quality and architecture findings

| # | Finding | Location | Impact |
|---|---|---|---|
| 1 | The two dashboards (AWS lines roughly 150-200, GCP roughly 215-235 of `page.tsx`) are copy-pasted JSX. Any chart change must be made twice and has already drifted. | `page.tsx` | High (maintainability) |
| 2 | `connectAWS` and `connectGCP` duplicate the connect, then parallel-cost-and-scan pattern. A shared `useCloudAnalysis(provider)` hook plus a typed API client would remove it. | `page.tsx` | High |
| 3 | Single 20 KB component with 14 `useState` hooks, mixed wizard, form, API and rendering. Not testable in isolation. | `page.tsx` | High |
| 4 | Shared result state across providers (stale data bug, see F2.1). | `page.tsx` | High (correctness) |
| 5 | Credentials re-sent in every request (3 per analysis), because the backend is stateless and the browser holds them. AWS secret remains in React state until reload. | `page.tsx`, `routes.py` | High (security) |
| 6 | API types are hand-written and unchecked at runtime (`as CostData`). A backend change breaks the UI silently. FastAPI already exposes OpenAPI at `/openapi.json`, which can generate types. | `page.tsx` | Medium |
| 7 | Error handling: `costResponse.json()` is called without checking the content type. A proxy returning HTML (502) would throw inside the `try` and be shown as a generic failure, overwriting the "Connected successfully" message. Cost and scan errors are merged into one state. | `page.tsx` | Medium |
| 8 | No fetch timeout/abort, no retry, no request de-duplication or caching (no TanStack Query/SWR). Re-clicking runs three backend calls again, including billed Cost Explorer calls. | `page.tsx` | Medium |
| 9 | Dead/unused code: `maxBarCost`, `step` identifies "0" as a step while the indicator suggests 3 steps (step 0 is displayed as step 1 of 3, then step 1 shows 2, then 3), unused `provider === "Azure"` fields. | `page.tsx` | Low |
| 10 | Hard-coded API default and absolutely no config for environments; the deployed IP is injected through compose. Build-time inlining forces image rebuilds per environment. | `Dockerfile`, `docker-compose.yml` | Medium |
| 11 | Build/tooling: no ESLint, no Prettier, no unit/e2e tests, no typecheck script, no lockfile, `npm install` rather than `npm ci`, no `.dockerignore`, development-style single-stage image. CI only builds. | `package.json`, `Dockerfile`, CI | Medium |
| 12 | Whole page is `'use client'`. Landing/hero content could be a server component to reduce JS shipped (minor now, the app is small). | `page.tsx` | Low |
| 13 | CSS: single global file with generic class names (`.provider`, `.finding`, `.risk`), duplicated media query blocks, magic numbers, no tokens. Will not scale to multiple pages. | `globals.css` | Medium |
| 14 | `money()` always uses `en-US` formatting, although the product's demo currency is INR and the default region is Mumbai. Locale should be configurable. | `page.tsx` | Low |

## F5. API integration and data flow (frontend view)

```
[Form state] --click--> connectAWS()/connectGCP()
   1) POST /api/cloud/{aws|gcp}/connect        (credentials)
        ok -> setAccountId / setMessage
        fail -> throw Error(detail)  -> setMessage(error)
   2) Promise.all([
        POST /api/cloud/{aws|gcp}/costs,          (credentials again)
        POST /api/cloud/{aws|gcp}/recommendations (credentials again)
      ])
        ok  -> setCosts(...) / setScan(...)
        !ok -> setCostError(detail)  (both failures concatenated)
   3) finally: setLoading(false)  (GCP also clears the key textarea)
[costs, scan] --render--> bars computed in render (no memoisation; fine at this size)
```

Contract facts used by the UI (from `routes.py`): `costs` returns `period`, `total`, `currency`, `services[]`, `daily[]`, `source`, `note`. `recommendations` returns `findings[]`, `scan_status[]`, `supported_checks[]`, `note`. The UI reads `supported_checks` nowhere (it is typed but not displayed). The unused `GET /api/recommendations` demo endpoint is not called.

Currently **no** frontend call is made to health, history, accounts or any persisted data, because those do not exist in the backend.

## F6. Frontend security considerations

1. **Secrets in the browser.** AWS access key and secret and the pasted GCP private key live in React state and in the request bodies. The AWS secret is not cleared after use. Browser extensions, XSS, or any logging proxy could read them. The target design (assume-role, server-side secrets) removes the need for the browser to ever hold cloud secrets.
2. **Plain HTTP** is the deployed default (`http://34.93.14.133:8000`). The GCP form itself warns about this. HTTPS is a precondition for anything beyond throwaway test credentials.
3. **No auth/session.** The UI has no login; nothing identifies the user. Combined with the backend having no auth, the API is open.
4. **`NEXT_PUBLIC_*` is public by design**; only non-secret values (the API URL) are used, which is correct. Never place keys in such variables.
5. **No security headers/CSP** in `next.config.ts`. Recommend CSP, `X-Content-Type-Options`, `Referrer-Policy`, `frame-ancestors` once HTTPS exists.
6. **XSS surface is low:** server text is rendered via React text nodes (auto-escaped); no `dangerouslySetInnerHTML` found. Resource names come from cloud tags, still escaped.
7. Browser autofill/password-manager handling: AWS key id uses `autoComplete="off"`, secret uses `new-password`. Reasonable.
8. Error `detail` strings from the backend are displayed verbatim. They are currently generic and safe; keep them free of internal details.

## F7. Proposed (NOT existing): better product experience

Nothing in this section is implemented. Items depending on backend work are flagged **[needs backend]**.

### Information architecture

```
App shell (header: logo, account switcher, "Data as of" + Refresh, user menu)
├── Overview
│   ├── KPI row: Month-to-date spend | Forecast month-end [backend] | Last month total [backend] | Potential savings [backend]
│   ├── Spend trend: daily this month vs previous month overlay [backend: prev month query]
│   ├── Top services (top 8 + "Other"), toggle bar/table
│   └── Top 5 recommendations by estimated saving
├── Cost Explorer (drill-down)
│   ├── Group by service / region / tag [backend], date range picker
│   └── Table view with CSV export
├── Recommendations
│   ├── Filters: provider, service, risk, status (new/dismissed/approved) [backend]
│   ├── Sorted list/table, bulk select
│   └── Detail drawer: evidence (metrics), suggested action, console link, "Request approval" [needs approval workflow]
├── Resources (inventory)  [needs backend persistence]
├── Accounts
│   ├── Connected accounts (AWS/GCP), status, last scan
│   ├── Add account wizard (assume-role / ADC instructions + copyable template)
│   └── Permissions check (which checks are allowed, mirrors `scan_status`)
├── Scan history [needs DB] : runs, duration, findings delta
└── Approvals [needs workflow] : pending / approved / audit log
```

### Design principles
- One consistent provider-agnostic data model on the frontend (`CostSummary`, `Finding`, `ScanStatus`), with the provider differences hidden behind adapters, so a new provider does not require copy-pasted UI.
- Lead with answers: "You've spent X this month (+/- Y% vs last month). You could save Z by reviewing N items."
- Keep the honesty already present in the copy: label estimates vs billed actuals, show "data as of", show scan coverage and unsupported checks.
- Desktop-first dashboard grid (12-col, max ~1280px), cards stack on mobile.

### Recommended component structure

```
frontend/
├── app/
│   ├── layout.tsx
│   ├── (marketing)/page.tsx            landing
│   ├── (app)/layout.tsx                shell (header, nav)
│   ├── (app)/overview/page.tsx
│   ├── (app)/costs/page.tsx
│   ├── (app)/recommendations/page.tsx
│   ├── (app)/accounts/page.tsx
│   └── (app)/accounts/new/page.tsx     connect wizard
├── components/
│   ├── ui/            Button, Card, Badge, Input, Select, Skeleton, Alert, Tabs, Table, EmptyState
│   ├── charts/        SpendTrendChart, ServiceBreakdown (wrap one chart lib, or keep SVG)
│   ├── cost/          KpiCard, CostSummary, ServiceList
│   ├── findings/      FindingCard, FindingTable, RiskBadge, FindingFilters
│   └── accounts/      ProviderPicker, AwsConnectForm, GcpConnectForm, ScanCoverage
├── lib/
│   ├── api/client.ts   typed fetch wrapper (timeout, error normalisation, base URL)
│   ├── api/types.ts    generated from FastAPI OpenAPI
│   ├── format.ts       money/date/number with configurable locale
│   └── providers.ts    provider metadata and adapters
├── hooks/             useCostSummary, useFindings, useScan (React Query or SWR)
└── styles/            tokens.css (CSS variables), then component styles (CSS Modules or Tailwind, a team decision)
```

## F8. Prioritised frontend roadmap

**P0: correctness and security (do first, small)**
1. Reset or key results per provider so AWS data can never show under GCP (F2.1). Small, isolated fix in `page.tsx`.
2. Hide or mark Azure as unavailable; remove inert Azure inputs.
3. Clear the AWS secret from state after use; stop sending credentials 3 times once backend supports a session or assume-role (coordinate with backend P0).
4. Add `.risk-high` style, `role="alert"` on errors, visible `:focus-visible` outlines.

**P1: structure (enables everything else)**
5. Extract `lib/api/client.ts` with timeout, JSON/HTML-safe error handling, and typed responses (generate types from `/openapi.json`).
6. Extract components from `page.tsx`: `CostOverview`, `FindingsList`, `ScanCoverage`, `ProviderPicker`, one shared dashboard used by both providers.
7. Introduce a `useCloudAnalysis` hook with separate cost and scan state and errors (show partial results, with a retry per section).
8. Add design tokens (CSS variables), fix the duplicate media blocks, and set a font stack that renders consistently.

**P2: dashboard experience**
9. Dashboard shell with navigation and a wide layout; KPI row; top-N services; sortable/filterable findings with risk/service grouping.
10. Month vs previous month comparison and forecast (needs backend endpoint changes).
11. Proper chart component with axes, tooltips on focus/touch, and an accessible data table fallback.
12. Account management and scan history pages (need backend persistence and auth).

**P3: quality tooling**
13. ESLint + Prettier, `typecheck` script, Vitest + React Testing Library for components, Playwright for the connect flow against a mocked API; add to CircleCI.
14. Lockfile, `npm ci`, `.dockerignore`, multi-stage Docker image with `output: "standalone"`, runtime-configurable API URL (via a same-origin reverse proxy or Next rewrites) so one image works in all environments.
15. Accessibility pass (contrast check, keyboard flow, screen-reader testing), responsive QA across breakpoints, i18n/locale-aware currency.

## F9. Questions to settle with the lead (frontend-specific)

1. Is the target a single-page analyser (as now) or a multi-page authenticated dashboard with saved accounts and history? This determines routing, state and backend scope.
2. Which component/styling approach is preferred (Tailwind, CSS Modules, shadcn/ui, or the current plain CSS)? Is adding a chart library (Recharts/ECharts) acceptable?
3. Will Azure be in scope? If not, remove it from the UI now.
4. Should the currency and locale follow the provider billing currency, a per-organisation setting, or INR as the demo suggests?
5. What are the success metrics for the UI (time to first insight, savings identified, scan completion)?
6. What accessibility standard is required (WCAG 2.1 AA?) and which browsers/devices must be supported?
7. Is there a design system or brand guideline (logo, colours, name: "Cloud Cost Optimizer" vs "Cloud Cost Optimization")?
8. When credentials move server-side, how will users authenticate to the product (SSO, email/password, cloud IdP)?
9. Which frontend tests are required before merge, and should they run in CircleCI?



---

# PART C: IMPLEMENTATION HISTORY (chronological; each entry preserved as written)

# Frontend Fixes: Phase 1 (Stale Results, Azure, AWS Secret)

Date: 2026-11-24. Scope limited to three approved tasks. No backend, infrastructure, database or dependency changes. Nothing committed, pushed or deployed.

## What changed

**Task 1: stale provider results (audit item F2.1).** In `frontend/app/page.tsx` the result state (`costs`, `scan`, `message`, `costError`, `accountId`) was shared by AWS and GCP and only reset when a connect button was clicked. Now:
- A new `resultsProvider` state records which provider produced the stored results. It is set at the start of `connectAWS()` / `connectGCP()`.
- The raw state is renamed (`rawCosts`, `rawScan`, `rawMessage`, `rawCostError`, `rawAccountId`). The names the JSX uses (`costs`, `scan`, `message`, `costError`, `accountId`) are now derived and are empty unless `resultsProvider === provider`. The rendering JSX is unchanged, so headings, charts, findings and scan coverage can only appear under the provider that produced them.
- `connectGCP()` now also resets `accountId` (it did not before).
- The "Back" button and the provider tiles are disabled while a request is in flight, so the provider cannot be switched mid-request.

**Task 2: Azure.** In `page.tsx` a `PROVIDERS` config array (`id`, `name`, `logo`, `available`) now drives the provider tiles. Azure has `available: false`: its tile is disabled and says "Coming soon - not yet available", so step 2 cannot be reached for Azure. The inert Azure form (four inputs and a disabled button) was removed. `Provider` type still includes `"Azure"`. To add Azure later: add its connect form and handler, then set `available: true`. Three CSS rules for disabled tiles and the disabled Back button were added to `globals.css`.

**Task 3: AWS secret.** `connectAWS()` now calls `setSecretAccessKey("")` in its `finally` block, so the secret is cleared after every attempt, successful or failed. Error messages shown to the user are unchanged (they come from the backend's generic `detail` strings or fixed fallbacks); nothing logs credentials, and no `console` calls were added.

## Files modified
- `frontend/app/page.tsx`
- `frontend/app/globals.css` (3 added rules)
- `document/claude.md` (this section)

## Why
- Task 1 removed a correctness bug that could show AWS spend under a "GCP" heading.
- Task 2 stopped offering a provider that cannot work and removed a form that looked functional but was not.
- Task 3 reduces how long the secret stays in browser memory and form state.

## Behaviour, before and after
| Scenario | Before | After |
|---|---|---|
| Analyse AWS, Back, choose GCP | AWS numbers shown under "GCP Cost Overview" | GCP view is empty until GCP is analysed (results are hidden because `resultsProvider` is AWS) |
| Return to AWS afterwards | n/a | The previous AWS results reappear (they are kept, tagged as AWS) |
| Azure tile | Selectable, leads to a dead form | Disabled, labelled coming soon |
| AWS secret after attempt | Stays in the field/state | Cleared; user must retype it to re-run |
| Switch provider during a request | Possible; late response could populate the wrong view | Back and tiles disabled while loading |

## Verification performed
- Reviewed the complete `git diff`: only `page.tsx` (+33/-12 approx.) and `globals.css` (+3 lines plus one blank line) changed; `document/` was already untracked. No unrelated changes.
- **Lint, type check and build were NOT run.** `frontend/node_modules` does not exist, `tsc` is not installed globally, and installing packages was not permitted. The project also defines no lint or test scripts. Correctness was checked by reading the code only (types in `PROVIDERS`, no leftover references to removed `"Azure"` branches, hook order unchanged). The CI `npm run build` job (CircleCI) or a local `npm install && npm run build` is the first real compile check and **still needs to be run**.
- No browser or runtime test was done. The before/after table above describes what the code does, not observed behaviour.

## Remaining limitations
- The AWS secret and GCP key are still sent to the backend three times per analysis and held by the backend request only for its duration; clearing form state does not remove anything already transmitted. The access key ID, region and GCP project fields are not cleared (not requested).
- Clearing the secret means a re-run needs the secret retyped (no refresh button yet).
- Results for the non-selected provider are kept in memory (hidden), and only one provider's results are kept at a time: analysing GCP overwrites stored AWS results.
- All other items in the frontend audit (F4 to F9) are unchanged and not started: duplicated AWS/GCP dashboard JSX, no typed API client or timeouts, accessibility gaps, `.risk-high` style, tests and lint tooling, HTTPS.
- The CSS insertion added one extra blank line in `globals.css` (cosmetic).


---

# Frontend Fixes: Phase 2 (Provider Guard, Safe API Errors, CSS Cleanup) and Backend Validation-Error Security Review

Date: 2026-11-24. Follows the Phase 1 validation review. Only `frontend/app/page.tsx` and `frontend/app/globals.css` were changed. No backend, cloud integration, infrastructure, database or dependency changes. Nothing committed, pushed or deployed.

## Changes

**Task 1: unavailable-provider guard (`page.tsx`).**
- New helper `isAvailable(id)` reads the existing `PROVIDERS` config (`available` flag).
- New `selectProvider(id)` returns without doing anything when `loading` is true or the provider is not available. The tile `onClick` now calls it instead of `setProvider` directly. The `disabled` attribute is kept as well.
- The "Continue to connect" button is disabled unless `isAvailable(provider)` and its handler re-checks before `setStep(2)`.

**Task 2: safe API error handling (`page.tsx`).**
- `apiErrorMessage(detail, fallback)`: string `detail` is trimmed and capped at 300 characters (empty uses the fallback). Array `detail` (FastAPI 422) is reduced to a list of **field labels only**, taken from the last element of each entry's `loc` and mapped through a fixed `FIELD_LABELS` table, giving "Please check these fields and try again: Secret Access Key." Unknown fields or any other type give a generic message or the fallback. The `input`, `msg` and `ctx` members of validation errors are never read.
- `readJson(response)`: parses JSON without throwing and returns an object or `null`, so an HTML error page (for example from a proxy) no longer throws out of the handler and overwrites the success message.
- `connectAWS()` and `connectGCP()` use both helpers for connect, cost and scan responses. A non-OK status or an empty body uses the fallback text. Successful responses are handled as before (`setCosts`, `setScan`, account ID and project ID messages unchanged, with `String(... ?? "")` for the ID values).
- No raw `detail`, array or object reaches React state or JSX. Thrown errors are only the ones created by these helpers or the existing fixed GCP key messages; network failures show the browser's own short message.

**Task 3: CSS cleanup (`globals.css`).** All lines are now CRLF (the file was CRLF with 3 LF-only lines from Phase 1) and the extra blank line was removed. The diff against the repository is exactly the 3 added rules.

## Error handling before and after

| Case | Before | After |
|---|---|---|
| Connect returns 422 (short secret, etc.) | `new Error(array)`: user sees "[object Object]" | "Please check these fields and try again: Secret Access Key." |
| Cost or scan response returns 422 | Array put in React state; rendering it would throw ("Objects are not valid as a React child") | Same field-label message, shown as text |
| Non-JSON response (HTML 502) | `response.json()` threw; connect success message replaced by a parse error | Fallback message, e.g. "Could not load AWS billing data." |
| String `detail` | Shown as-is | Shown trimmed and capped at 300 characters |
| Provider selection | Only the HTML `disabled` attribute | Also guarded in code (tile handler and Continue handler) |

## Security investigation: validation errors and credential exposure (read-only, source based)

Evidence reviewed: `backend/app/main.py`, `backend/app/api/routes.py`, `backend/requirements.txt` (fastapi 0.117.1, pydantic via FastAPI), and the upstream FastAPI 0.117.1 `fastapi/exception_handlers.py` (fetched; FastAPI is not installed locally).

1. **No custom exception handlers, logging or debug settings** exist in the backend (searched for `exception_handler`, `RequestValidationError`, `logging`, `logger`, `print(`, `traceback`, `debug`: no matches). FastAPI's default handlers therefore apply.
2. **Confirmed from source: the default 422 handler returns `{"detail": jsonable_encoder(exc.errors())}`.** FastAPI 0.117.1's pydantic-v2 compatibility layer builds these with `errors(include_url=False)` only, so Pydantic's default `include_input=True` applies, and each error entry carries an `input` field with the value that failed validation (Pydantic documents this behaviour). This is a source-supported conclusion; **it has not been confirmed by sending a request** (needs runtime test).
3. **Which credential fields are affected.** `AWSConnectionRequest` has `min_length=16` on `access_key_id` and `secret_access_key`. A submitted secret shorter than 16 characters would be echoed back in the 422 body's `input` for that field. For "missing field" errors on a body model, Pydantic reports the parent object as `input`, so a request that omits a required field (for example `project_id` in `GCPConnectionRequest`, while sending a `service_account_key`) could echo the whole request body, including a private key. Exact shapes need a runtime check.
4. **Who can see it.** The echo goes back to the same caller that sent the value, so this is not cross-user leakage. Exposure points are browser dev tools or network logs, any HTTP proxy/load balancer/WAF logging response bodies, and the user's own screen if rendered. The deployed setup uses plain HTTP, which widens that exposure. Severity: **low to medium, confirmed by source, hardening recommended.** The frontend change above ensures this content is never rendered.
5. **Other error paths checked, no credential exposure found.** All `HTTPException` details in `routes.py` are fixed strings. `handle_aws_error` and the GCP handlers return static messages; the original exceptions are chained with `from exc` but are never included in responses. `connect_aws` catches `ClientError` and `BotoCoreError`; `aws_recommendations` catches only `ClientError`, so a `BotoCoreError`/other exception there would produce a 500 whose default body is the generic "Internal Server Error", with any traceback going to the server log (not the response). Uvicorn does not log request bodies by default, and the app adds no logging. Whether tracebacks or server logs would include secret values (for example through exception messages) has not been verified and needs confirmation.
6. **Not a finding, but related:** the backend still receives raw keys over HTTP (see earlier sections), and the 422 echo adds a second place where they can appear.

**Recommended backend fix (not implemented, outside this approval):** register a `RequestValidationError` handler in `main.py` that returns only `loc` and `msg` (or `type`) for each error and drops `input` and `ctx`; add a test that posts a short secret and asserts the secret is absent from the response; add a catch for `BotoCoreError` in `aws_recommendations`.

## Files modified
- `frontend/app/page.tsx`
- `frontend/app/globals.css`
- `document/claude.md` (this section)

## Verification performed
- `git diff --check`: no output, exit code 0 (no whitespace errors).
- Line endings: `globals.css` 118 CRLF lines, 0 LF-only, no BOM. `page.tsx` 0 LF-only lines.
- `git status --short`: ` M frontend/app/globals.css`, ` M frontend/app/page.tsx`, `?? document/`.
- Static review of the new TypeScript (types of `unknown` handling, `Record<string, unknown>` casts via `unknown`, no remaining `.json()` outside `readJson`, no remaining raw `detail` usage). **Not compiled, linted or run**: `node_modules` is absent, no packages may be installed, and no lint or test scripts exist.

## Remaining runtime verification
- `npm install && npm run build` (or the CircleCI `frontend-build` job) to compile.
- In a browser or with a mocked API: 422 on connect, 422 on costs/scan, HTML 502 body, string `detail`, empty body, network failure; confirm only the sanitised text appears.
- Confirm Azure cannot be selected through mouse, keyboard or removing the `disabled` attribute in dev tools.
- Send a short secret to `/api/cloud/aws/connect` (with a dummy value) and inspect the 422 body to confirm or refute the `input` echo; repeat with a missing `project_id` on the GCP route using a dummy key.
- Check server logs for any credential values after a failed request.

## Remaining limitations
- The backend still returns `input` in validation errors until a handler is added.
- Credentials are still sent 3 times per analysis and over HTTP.
- Error text from the connect step in the `catch` branch can still be a browser network message (for example "Failed to fetch"); it is short and contains no payload.
- The heading values using live form fields (AWS region, GCP project ID) issue from the Phase 1 review is still open.


---

# Backend Security Fix: Validation Errors Echoing Submitted Credentials

Date: 2026-11-24. Scope: `backend/app/main.py`, new `backend/tests/test_validation_errors.py`, this document. No changes to cloud integrations, IAM permissions, infrastructure, frontend or dependencies. Nothing committed, pushed or deployed.

## Original issue
All cloud endpoints take credentials in the JSON body (`AWSConnectionRequest`: `access_key_id`, `secret_access_key`, `region`; `GCPConnectionRequest`: `project_id`, `billing_export_table`, `service_account_key`). When a request failed validation, the response was FastAPI's default 422 body.

## Why it happened (verified from project configuration and source)
- `requirements.txt` pins `fastapi==0.117.1` and `pydantic-settings==2.10.1`, which requires Pydantic v2. No Pydantic pin exists, so the exact Pydantic version is whatever pip resolves (needs confirmation).
- `main.py` registered no exception handlers, so FastAPI's default `request_validation_exception_handler` applied. It returns `{"detail": jsonable_encoder(exc.errors())}` (upstream FastAPI 0.117.1 source, fetched and read).
- FastAPI 0.117.1 builds those errors with Pydantic v2's `errors(include_url=False)`, which leaves `include_input=True` and `include_context=True`. Each error entry therefore carried `input` (the submitted value) and, for some error types, `ctx`.
- Consequences: a secret shorter than the 16-character minimum came back in the 422 body. A missing-field error reports the parent object as `input`, so omitting `project_id` while sending a `service_account_key` could return the entire body including the private key.
- **Not confirmed by a live request** (see "Test results"). The conclusion rests on source reading of FastAPI and Pydantic documented behaviour.

The echo goes only to the caller that sent the data, but it is visible to browser dev tools, any proxy or logger recording response bodies, and the connection is plain HTTP in the current deployment.

## The fix
`backend/app/main.py` now registers `safe_validation_error_handler` for `RequestValidationError`:
- Status stays 422.
- `detail` is still a list, each entry has exactly `loc`, `msg`, `type`:
  - `loc`: the error location (for example `["body", "secret_access_key"]`); parts that are not str/int are converted with `str()`.
  - `msg`: `"Field required."` when the error type is `missing`, otherwise `"Invalid value."` (generic, never Pydantic's original message).
  - `type`: Pydantic's error type code (for example `string_too_short`, `missing`, `json_invalid`).
- `input`, `ctx`, `url` and original messages are dropped. No traceback or request data is included, and nothing is logged.
- Compatible with the frontend `apiErrorMessage()` helper, which reads only `detail[*].loc[-1]` when it is a string (malformed JSON gives an integer last element, which the helper treats as unknown and shows its generic message).

### Response format
Before (illustrative of the default format; not captured from a live run):
```json
{"detail":[{"type":"string_too_short","loc":["body","secret_access_key"],"msg":"String should have at least 16 characters","input":"<the submitted secret>","ctx":{"min_length":16}}]}
```
After:
```json
{"detail":[{"loc":["body","secret_access_key"],"msg":"Invalid value.","type":"string_too_short"}]}
```

## Regression tests (`backend/tests/test_validation_errors.py`)
All values are dummies; no cloud calls (the valid-request test replaces `app.api.routes.aws_session` with a fake).
1. AWS short secret: 422, secret and access key ID absent from the response text, `loc` ends in `secret_access_key`.
2. AWS missing secret: 422, the access key ID (which the default handler would have echoed via the whole-body `input`) is absent, error type is `missing`.
3. GCP missing `project_id` with a dummy private key: 422, private-key marker, header text and client email absent, `loc` ends in `project_id`.
4. Malformed JSON body: 422, submitted fragment absent.
5. Every error entry has exactly the keys `loc`, `msg`, `type` (no `input`, no `ctx`).
6. Unchanged behaviour: a valid AWS connect request (STS faked) returns 200 with the same body as before; `/api/health`, `/` and `/api/recommendations` are unchanged.

### Test results (honest status)
- **The tests have NOT been executed.** FastAPI, Pydantic, boto3 and `httpx` are not installed in this environment (Python 3.14.2 locally; the project targets Python 3.12), and installing packages was not approved.
- Only `python -m py_compile` on `main.py` and the new test file was run, and it succeeded (syntax only). The `__pycache__` folders it created were removed.
- The existing test infrastructure is minimal: one pytest file; `pytest` is not in `requirements.txt` and CircleCI does not run tests. The new tests also need `httpx` (used by `fastapi.testclient`).
- Smallest proposed setup (needs approval): a `backend/requirements-dev.txt` with `pytest` and `httpx` (pinned), then `pip install -r requirements.txt -r requirements-dev.txt` and `python -m pytest` from `backend/`, plus a CircleCI step running it.

## Other backend error paths reviewed
All `HTTPException` details in `routes.py` are fixed strings, and original exceptions are chained but not returned. Unhandled exceptions produce FastAPI's generic 500 body. See "Remaining limitations" for what was not verified.

## Remaining security limitations
- Credentials are still accepted in request bodies, sent 3 times per analysis, over plain HTTP in the current deployment. Assume-role onboarding, HTTPS and authentication remain open (see earlier sections).
- The fix covers `RequestValidationError` only. Other responses that could carry user input were not found, but server logs and tracebacks (for example from a `BotoCoreError` in `aws_recommendations`, which is not caught) were **not** verified for secret content; they are not part of response bodies.
- The `type` code and `loc` are returned, so field names remain visible (intended, and needed by the UI).
- The handler has not been exercised against a running server; confirm with the tests above and with a manual request using dummy values.
- There is no rate limiting or authentication on these endpoints.


---

# Backend Development and Test Setup

Date: 2026-11-24. Added `backend/requirements-dev.txt`. Production `backend/requirements.txt`, the Dockerfile, CircleCI and all source files are unchanged in this step. **No packages were installed and no tests were run.**

## Existing conventions (inspected)
- `backend/requirements.txt` has exact pins (`==`) for 9 packages and no test tooling. FastAPI is `0.117.1`, which declares `starlette>=0.40.0,<0.49.0` and, for its test client extra, `httpx>=0.23.0,<1.0.0`.
- Tests live in `backend/tests/` as plain pytest functions (`test_recommendations.py`, and `test_validation_errors.py` from the security fix) importing `app...`, so they must run with `backend/` as the working directory.
- The backend image uses Python 3.12 (`python:3.12-slim`); CircleCI uses `cimg/python:3.12`. CI currently only runs `compileall`, not tests.

## `backend/requirements-dev.txt`
```
-r requirements.txt
pytest==9.2.0
httpx==0.28.1
```
| Package | Version | Why | Compatibility evidence |
|---|---|---|---|
| pytest | 9.2.0 | Test runner (not previously declared anywhere) | PyPI page lists 9.2.0 as the latest release (2026-10-27), requires Python >=3.10 and lists 3.12 |
| httpx | 0.28.1 | Required by `fastapi.testclient.TestClient` | PyPI lists 0.28.1 (latest, 2024-12-06), Python >=3.8 incl. 3.12; inside FastAPI 0.117.1's `<1.0` range |

The production requirements are included with `-r requirements.txt`, so a single command installs everything. Compatibility with the exact resolved Starlette/Pydantic versions is based on declared version ranges and has **not** been verified by installing.

## Commands (not yet executed)
Use Python 3.12 to match the image; this machine's default Python is 3.14.2, which was not evaluated against the pinned production packages.
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
python -m pytest
```
Linux/macOS: `source .venv/bin/activate` instead of the Activate script. `.venv/` is already in `.gitignore`. Run from `backend/` so `import app` resolves (`python -m pytest` adds the current directory to the path).

Expected: `test_recommendations.py` (1 test) and `test_validation_errors.py` (6 tests). Results are unknown until run.

## Notes and limitations
- CircleCI is unchanged: it neither installs the dev requirements nor runs pytest. Adding a test step needs separate approval.
- pytest 9.2.0 is a very recent release. If it causes trouble with the project, an earlier pinned 8.x is a reasonable fallback (not evaluated).
- Dev requirements are not copied into the Docker image (the Dockerfile installs only `requirements.txt`).


---

# Phase 0.1 execution log: dev environment and tests (2026-11-24)

Approved scope: create `backend/.venv` with Python 3.12, activate, `pip install -r requirements-dev.txt`, run `python -m pytest -v`, record results.

## Commands executed and actual results
| # | Command (from `backend/`) | Result |
|---|---|---|
| 1 | `py -3.12 --version` | `Python 3.12.10` |
| 2 | `py -3.12 -m venv .venv` | exit code 0; `backend/.venv` created |
| 3 | `.\.venv\Scripts\python.exe --version` and `-m pip --version` | `Python 3.12.10`; `pip 25.0.1` from `backend\.venv\Lib\site-packages\pip` (venv's own python.exe runs fine) |
| 4 | `.\.venv\Scripts\Activate.ps1`, then `python --version`, `(Get-Command python).Source` | `Python 3.12.10`; source `...\backend\.venv\Scripts\python.exe` (activation worked) |
| 5 | `pip install -r requirements-dev.txt` | **FAILED to start.** Exact error: `ResourceUnavailable: Program 'pip.exe' failed to run: An error occurred trying to start process 'C:\Users\devas\Downloads\cloud-cost-optimazation\backend\.venv\Scripts\pip.exe' with working directory '...\backend'. An Application Control policy has blocked this file.` |
| 6 | `python -m pytest -v` | **Not run** (task rule: stop if installation fails). |

## Outcome
- Packages installed: **none** (pip never executed; no download occurred). Test collection count: **not available**. Pass/fail/error counts: **not available**. No tracebacks exist because no test ran.
- Cause: a Windows Application Control policy on this machine blocks the `pip.exe` launcher executable in the venv. This is a machine security policy, not a project defect. The venv's `python.exe` is not blocked.
- Not done, by instruction: no workaround was attempted, no requirements, code, tests, CI or Docker files were changed, no Git commands were run.
- Side effect to know about: `backend/.venv/` now exists (contains only pip and the standard venv files). It is covered by `.gitignore` (`.venv/`).

## Options for the owner (decision needed)
1. Run the same install via the interpreter instead of the launcher: `python -m pip install -r requirements-dev.txt`. It uses the same pip 25.0.1 and the same requirements file but starts `python.exe` rather than `pip.exe`. Not attempted, because the block may be an intentional policy; confirm it is acceptable.
2. Ask the machine's administrator to allow the venv executables (or the project folder).
3. Run the tests elsewhere (Docker, CI, or another machine). Docker was not tried; note the image installs only `requirements.txt` and has no pytest.

Status of the 7 expected tests: **never executed; results unknown.**


---

# Phase 0.1 retry: install and test run (2026-11-24)

Approved scope: use the venv interpreter explicitly (`.venv\Scripts\python.exe -m pip ...`), never `pip.exe`; stop at once if Windows blocks it. It was **not** blocked.

## Commands executed (from `backend/`) and actual results
| # | Command | Result |
|---|---|---|
| 1 | `.venv\Scripts\python.exe -m pip install -r requirements-dev.txt` | **Exit code 0.** `Successfully installed` 58 packages (listed below). Only notice: pip 25.0.1 can be upgraded to 26.3 (not done, out of scope). |
| 2 | `.venv\Scripts\python.exe -m pip check` | `No broken requirements found.` |
| 3 | `.venv\Scripts\python.exe -m pip list --format=freeze` (filtered) | boto3==1.40.42, fastapi==0.117.1, httpx==0.28.1, pydantic==2.14.4, pytest==9.2.0, starlette==0.48.0, uvicorn==0.36.0 |
| 4 | `.venv\Scripts\python.exe -m pytest -v` | **Exit code 0. 7 collected, 7 passed, 0 failed, 0 errors, 1 warning, 4.33 s.** |

Environment: Python 3.12.10, pytest 9.2.0, pluggy 1.7.0, plugin anyio 4.16.0, platform win32, rootdir `backend/`.

Full installed set reported by pip (direct pins match both requirements files; the rest are transitive and were resolved by pip at install time, so they are **not pinned** and can differ on another day): annotated-types 0.8.0, anyio 4.16.0, boto3 1.40.42, botocore 1.40.76, cachetools 5.5.2, certifi 2026.11.20, charset-normalizer 3.5.3, click 8.5.1, colorama 0.4.6, fastapi 0.117.1, google-api-core 2.44.0, google-auth 2.40.3, google-cloud-bigquery 3.35.1, google-cloud-compute 1.38.0, google-cloud-core 2.8.0, google-crc32c 1.9.0, google-resumable-media 2.11.0, googleapis-common-protos 1.76.0, greenlet 3.5.6, grpcio 1.85.3, grpcio-status 1.85.3, h11 0.16.0, httpcore 1.0.9, httptools 0.9.0, httpx 0.28.1, idna 3.20, iniconfig 2.3.1, jmespath 1.1.0, opentelemetry-api 1.45.2, packaging 26.4, pluggy 1.7.0, proto-plus 1.29.0, protobuf 6.33.6, psycopg 3.2.10, psycopg-binary 3.2.10, pyasn1 0.6.5, pyasn1-modules 0.4.2, pydantic 2.14.4, pydantic-core 2.50.5, pydantic-settings 2.10.1, pygments 2.21.0, pytest 9.2.0, python-dateutil 2.9.0.post0, python-dotenv 1.2.4, pyyaml 6.0.4, requests 2.34.2, rsa 4.9.1, s3transfer 0.14.0, six 1.17.0, sqlalchemy 2.0.43, starlette 0.48.0, typing-extensions 4.16.0, typing-inspection 0.4.5, tzdata 2026.6, urllib3 2.8.0, uvicorn 0.36.0, watchfiles 1.3.0, websockets 17.4.

## Test results
```
tests/test_recommendations.py::test_demo_recommendations_have_required_fields PASSED
tests/test_validation_errors.py::test_aws_short_secret_is_not_echoed PASSED
tests/test_validation_errors.py::test_aws_missing_secret_does_not_echo_whole_body PASSED
tests/test_validation_errors.py::test_gcp_missing_project_id_does_not_echo_private_key PASSED
tests/test_validation_errors.py::test_malformed_json_body_is_not_echoed PASSED
tests/test_validation_errors.py::test_valid_request_behaviour_unchanged PASSED
tests/test_validation_errors.py::test_other_endpoints_unchanged PASSED
7 passed, 1 warning in 4.33s
```
Warning: `DeprecationWarning` from `starlette/testclient.py:51` about `anyio.abc.BlockingPortal` (third-party, harmless for now).

## What this proves and what it does not
- **Proven by execution:** the backend imports and starts under the pinned production requirements on Python 3.12.10; the custom validation handler returns 422 with `loc`/`msg`/`type` only; submitted dummy secrets, access key ID and private-key text do not appear in those responses; a valid AWS connect request (STS faked) returns the same 200 body; `/api/health`, `/` and `/api/recommendations` behave as before.
- **Resolved versions of interest:** Pydantic resolved to 2.14.4 and Starlette to 0.48.0 (inside FastAPI 0.117.1's `<0.49` range). This confirms Pydantic v2 is in use.
- **Not proven:** the tests were run only against the fixed app. The "before" behaviour (default FastAPI echoing `input`) was **not** reproduced live; that remains based on source reading. No real AWS or GCP call was made. The frontend remains uncompiled and unrun. CircleCI still does not run these tests.
- Housekeeping: pytest created `.pytest_cache/` and `__pycache__/` folders under `backend/`. `__pycache__/` is in `.gitignore`; `.pytest_cache/` carries its own ignore file. No source, requirements, Docker, CI or Git changes were made.

## Resulting status and next recommended action
Roadmap item 0.1 is done. Suggested next steps (each needs owner approval before starting): 0.3, confirm the "before" behaviour once by temporarily running the tests against FastAPI's default handler or a live dummy request (optional evidence for the original finding); 0.2, add a pytest step to CircleCI using `requirements-dev.txt`; 0.8, run the frontend build/type-check.

---

# Validation-error reproduction (2026-11-24)

Objective: check, in isolation, whether FastAPI's default 422 handler returns submitted values, and whether the project's current custom handler removes them.

## Method
- A temporary script was created **outside the repository** (in the user's temp folder) and deleted afterwards. No application code, tests, requirements, Docker, CI or configuration were modified, and the project's custom handler was not disabled or bypassed.
- It ran with the project's venv (`backend\.venv\Scripts\python.exe`: Python 3.12.10, fastapi 0.117.1, starlette 0.48.0, pydantic 2.14.4) with `PYTHONDONTWRITEBYTECODE=1`.
- Two apps were compared in the same process using `fastapi.testclient.TestClient`:
  1. **Default**: a brand-new `FastAPI()` that includes the project's real router (`app.api.routes.router`, so the real Pydantic request models) and has **no custom exception handler**. This reproduces the original behaviour (the project had no handlers before the fix).
  2. **Current**: the project's `app.main.app`, with the custom handler.
- Three requests were sent to each app, using only fabricated values (`DUMMYSECRET123`, `AKIADUMMYACCESSKEY1`, a text block with `DUMMYPRIVATEKEYMATERIAL`, `dummy@example.invalid`). All fail validation before any route body runs, so **no cloud call could occur** and none was made. No Git commands were run.

## Observed results
Default handler (no custom handler):
| Request | Status | Entry keys | Dummy values in response |
|---|---|---|---|
| AWS, secret 14 chars (min 16) | 422 | `ctx`, `input`, `loc`, `msg`, `type` | `DUMMYSECRET123` **present** |
| AWS, `secret_access_key` missing | 422 | `input`, `loc`, `msg`, `type` | `AKIADUMMYACCESSKEY1` **present** (inside whole-body `input`) |
| GCP, `project_id` missing, dummy key in body | 422 | `input`, `loc`, `msg`, `type` | `DUMMYPRIVATEKEYMATERIAL` and `dummy@example.invalid` **present** (`input` is the whole body dict) |

Raw default responses (fabricated data only):
```
{"detail":[{"type":"string_too_short","loc":["body","secret_access_key"],"msg":"String should have at least 16 characters","input":"DUMMYSECRET123","ctx":{"min_length":16}}]}
{"detail":[{"type":"missing","loc":["body","secret_access_key"],"msg":"Field required","input":{"access_key_id":"AKIADUMMYACCESSKEY1"}}]}
```

Current project app (custom handler): all three requests returned 422 with entry keys exactly `loc`, `msg`, `type`; `input` absent, `ctx` absent, and **none** of the dummy values appeared in any response.

## Conclusions (verified by execution, in-process)
1. The default handler **does include an `input` field** in 422 responses (and `ctx` for some errors).
2. Fabricated AWS secret text and fabricated GCP private-key text **do appear** in the default response. The whole-body echo on missing-field errors was confirmed, so a submitted private key can be returned when another required field is omitted.
3. The current custom handler **excludes** all of them.
The original finding (Part C, "Backend Security Fix") is therefore confirmed and the fix is confirmed effective in this environment.

## Limitations
- In-process test only: no running Uvicorn server, no Docker container, no browser, no network proxy. Server behaviour is expected to match because the same handler code path is used, but that was not tested.
- Only the 3 request shapes above were tried, on the two `connect` routes; other routes use the same models and handler path (not individually tested). Other error types (wrong value types, nested errors) were not exercised here.
- Results reflect the resolved versions listed above; transitive versions are not pinned and could change behaviour in future installs.
- This does not examine server logs, tracebacks or non-validation error responses (Phase 0.4 remains open).

---

# Logging and exception-handling security audit (2026-11-24)

Scope: backend only (`backend/app/main.py`, `backend/app/api/routes.py`, `backend/app/services/*.py`, `backend/Dockerfile`, `docker-compose.yml`, installed library behaviour). Read-only: no application code, tests, requirements, Docker, CI or configuration was changed, no Git commands were run, and no real credentials or cloud calls were used.

## Method
1. Static review of every file above for logging calls, exception handlers, middleware and where credentials flow.
2. One **temporary local experiment** (script in the user temp folder, deleted afterwards): the project's real app was served by Uvicorn on `127.0.0.1` with production-like logging (root logger at WARNING, `uvicorn.error` and `uvicorn.access` at INFO captured into memory). Fabricated credentials were sent to three routes. For the AWS route, the boto3 session was replaced **in the script only** with a fake that raises `botocore EndpointConnectionError`, to force an unhandled exception without any cloud call. The GCP request used a fabricated key that fails local parsing before any network step (reasoned from the code path; no network capture was done). Environment variables were not printed.

## Findings
| ID | File:line | Behaviour | Status | Risk and remediation |
|---|---|---|---|---|
| L1 | `main.py`, `routes.py`, `services/*.py` (whole files) | No `logging`, `print`, `traceback` or debug statements anywhere; no logging configuration; no custom middleware other than CORS (`main.py:21-32`); `FastAPI(...)` is created without `debug=True` (`main.py:9-13`). | **Ruled out** (app does not log) | None. Keep it this way; see policy L7. |
| L2 | `Dockerfile:9` (`uvicorn app.main:app --host 0.0.0.0 --port 8000`) | Uvicorn's default access log writes client address, method, path and status only. Experiment log lines looked like `POST /api/cloud/aws/connect HTTP/1.1" 422`. Credentials travel in POST bodies, not in URLs or query strings, so they are not in access logs. 0 of the fabricated values appeared in the captured log (5,981 characters, 74 lines). | **Ruled out** for bodies and headers | Would become exposed if credentials were ever moved into URLs or query strings. Never do that. |
| L3 | `routes.py:112-199` (`aws_recommendations`); catches at `:151`, `:177`, `:197` | Only `ClientError` is caught. A `BotoCoreError` (for example endpoint/connection or timeout errors, or `ParamValidationError`) is not caught, so it propagates. Experiment: HTTP 500, response body exactly `Internal Server Error`, and Uvicorn logged one `Exception in ASGI application` traceback. The traceback contained source lines and the exception message, but none of the fabricated key ID, secret, private-key text or the words `secret_access_key`, `access_key_id`, `private_key`. Python tracebacks do not print local variable values. | **Credential exposure ruled out** in this experiment. Stability issue **confirmed** | Exception messages can contain the endpoint URL (including the user-supplied region) and SDK text, not credentials. Remediation (L1 below): catch `BotoCoreError` and return a generic 502 without a stack trace. |
| L4 | `routes.py:39`, `:59`, `:107`, `:239`, `:260`, `:309`, `:343` (`raise HTTPException(...) from exc`) | Every client-visible `detail` is a fixed string. The original exception (which could carry SDK text, for example BigQuery SQL errors or JSON decode context) is chained but Starlette handles `HTTPException` normally and does not log it. Experiment: the GCP request returned 401 with only the fixed message and only an access-log line (the log contained exactly 1 `Exception in ASGI application` entry, from the AWS test). | **Ruled out** today; **potential** if someone later adds `logger.exception(...)` or logs `exc`/`exc.doc`, because `json.JSONDecodeError.doc` holds the raw pasted key text (`routes.py:226-227`) | Never log caught exceptions from these blocks with their message or attributes; log only the exception class name. |
| L5 | `routes.py:259`, `:308`, `:342` (`except Exception`) | Broad handlers convert every failure into a generic 400/401, including the 400 raised by `gcp_credentials` (it becomes 401). Nothing is logged or returned from the original exception. | **No exposure.** Diagnostic problem: real causes are invisible to operators | Replace with specific exceptions plus a safe log line (exception class and route only) so failures are debuggable without leaking data. |
| L6 | `routes.py:179`, `:198` (`scan_status.message`) | Returns the AWS error code (for example `AccessDenied`), not the message text. | **Ruled out** | None. |
| L7 | whole app | No log redaction policy and no rule against logging request bodies exists in the project. | **Process gap** | See "Recommended policy". |
| L8 | `routes.py:19-26`, `:220-242` (credential objects) | AWS keys go into `boto3.Session`; the GCP key into `service_account.Credentials`. Both live only for the request, are never stored, logged or returned. Success responses contain account ID, ARN, region, project ID, VM and RDS details (customer data, not credentials), returned only to the caller. | **Ruled out** for credentials; low sensitivity of other data | None needed beyond HTTPS and access control (Phase 0.5). |
| L9 | Libraries: botocore, urllib3, google-auth, Uvicorn | Application sets no log level, so the root logger stays at WARNING and library DEBUG/INFO logs are not emitted (consistent with the experiment). From general library knowledge (not tested here): botocore DEBUG logging prints request parameters and headers (including SigV4 text containing the access key ID, not the secret), and google-auth and urllib3 DEBUG can print request details. | **Potential** only if someone enables DEBUG (`logging.basicConfig(level=DEBUG)`, `boto3.set_stream_logger`, env-based debug switches). Library DEBUG behaviour was not verified | Do not enable DEBUG on those libraries in shared environments; if needed, add a redaction filter first. |
| L10 | `docker-compose.yml` | Container stdout/stderr go to Docker's default `json-file` logs with no rotation or retention settings configured. Access lines and tracebacks (no credentials, per above) persist on the host and are readable by anyone with Docker access. | **Low, potential** | Configure log rotation when deploying. |
| L11 | Not present today | No APM or error-tracking SDK (Sentry or similar). Such tools often capture local variables and request bodies by default, which would capture credentials. | **Potential future risk** | If ever added, disable local-variable capture and scrub request bodies and the credential field names before enabling. |
| L12 | `main.py:37-56` | Custom validation handler returns only `loc`, generic `msg` and `type` (confirmed earlier: reproduction and 7 passing tests). The 422 in this experiment returned no fabricated values. | **Fixed and verified** | None. |

## Answer to the audit question
Under the current code and configuration, **no path was found where AWS credentials, GCP private keys or request bodies reach server logs, tracebacks or error responses**. This conclusion rests on code reading plus one local experiment; it is not a guarantee for other environments.

## Recommended hardening (not implemented, awaiting approval)
- **L1/H1:** catch `BotoCoreError` in `aws_recommendations` (and keep generic responses); consider a global `Exception` handler that returns a generic 500 and logs only the exception class and route.
- **H2:** replace broad `except Exception` blocks with specific exceptions and a safe log line (class name plus route; never `str(exc)` of SDK exceptions or the request body).
- **H3:** add regression tests: (a) unhandled `BotoCoreError` returns the generic body with no fabricated values; (b) captured logs (`caplog`) contain no fabricated values after failing requests.
- **H4:** write the logging policy below into the project guidelines and keep it in code review.
- **H5:** Docker log rotation when deploying; no DEBUG library logging in shared environments.
- **H6:** if monitoring tools are introduced, configure scrubbing first.

## Recommended policy (to follow now)
Never log request bodies, headers, credential objects or caught exception messages from cloud SDK calls. Log only: route, status, exception class name. Never put credentials in URLs or query strings. Test with fabricated values only.

## Limitations
- The experiment ran on Windows with Python 3.12.10, outside Docker, with a faked AWS client. Real botocore and google-auth errors (network failure, expired token, malformed key accepted by the parser) were not generated.
- Library DEBUG-logging behaviour (L9) is from general knowledge, not tested.
- Reverse proxies, load balancers, WAFs and cloud logging agents in front of the deployed app are unknown and could log request bodies; they were not examined (deployment architecture is a Decision needed).
- The GCP request path was assumed not to reach the network because the fabricated key fails local parsing; no network monitoring confirmed it.
- Frontend and browser-side logging was out of scope.

---

# BotoCoreError handling in `aws_recommendations` (2026-11-24)

Scope: only the confirmed finding L3 from the logging audit. No global exception handler, no change to other broad handlers, frontend, requirements, Docker, CI or deployment. No Git commands, no real AWS/GCP calls.

## Inspection before editing
`aws_recommendations` (`backend/app/api/routes.py`) had two `try` blocks (EC2/EBS/Elastic IP, with a nested CloudWatch `try`; and RDS). Each caught only `ClientError`, so a `BotoCoreError` (connection, timeout or parameter errors) produced an unhandled 500 and a traceback in the server log. The nested CloudWatch `try` also catches only `ClientError`, so a `BotoCoreError` there propagates to the outer EC2 block. Existing tests did not cover this route.

## Implementation (`routes.py`)
- `import logging` and a module logger `logger = logging.getLogger(__name__)`.
- New helper `aws_sdk_unavailable(route, exc)`: logs exactly `AWS SDK error: route=<route> exception_class=<ClassName>` at ERROR level (no `exc_info`, no message, no body, headers, credentials or session) and returns `HTTPException(502, "Could not reach AWS to complete the scan. Please try again.")`.
- `except BotoCoreError as exc: raise aws_sdk_unavailable("aws/recommendations", exc) from None` added after the existing `except ClientError` in the EC2 block and in the RDS block. `from None` drops the exception chain so the SDK message is not attached to the raised error.
- The 502 message deliberately mirrors the existing Cost Explorer 502 (`"Could not reach AWS Cost Explorer. Please try again."`); the frontend already displays string `detail` values.
- Behaviour kept: `ClientError` handling (200 with `scan_status` entries), the success response shape and the findings logic are unchanged. A `BotoCoreError` now aborts the whole scan with 502 (it does not return partial results); this is a design choice to confirm.

## Tests (`backend/tests/test_aws_recommendations_errors.py`, 5 tests, all fabricated values)
1. EC2 `EndpointConnectionError` (message contains a fabricated endpoint marker): 502, body exactly the generic message, no marker, secret, key ID or "Traceback" in the response; captured logs contain the class name and the route, and do not contain the marker, the exception message, the fabricated secret or key ID; no log record carries `exc_info`.
2. RDS `ReadTimeoutError`: same assertions.
3. CloudWatch `ConnectTimeoutError` (nested call): same assertions (proves propagation to the outer handler).
4. Success path with fake EC2/EBS/EIP/RDS data: 200, the exact finding IDs and order, `scan_status`, `supported_checks` and `estimated_monthly_saving: null` unchanged.
5. `ClientError` (`UnauthorizedOperation`) behaviour unchanged: 200 with the existing `permission_missing_or_unavailable` entry and RDS still scanned.

## Test results (actually executed)
Command (from `backend/`, venv Python 3.12.10): `.venv\Scripts\python.exe -m pytest -v`
Result: **12 collected, 12 passed, 0 failed, 0 errors, 1 warning (third-party anyio/starlette DeprecationWarning), 0.65 s.** Breakdown: 5 new tests in `test_aws_recommendations_errors.py`, 6 in `test_validation_errors.py`, 1 in `test_recommendations.py`.
The tests were not run against the pre-fix code (the code was not reverted). The earlier logging experiment had shown the pre-fix behaviour for this scenario: HTTP 500 with a traceback in the log.

## Limitations
- Faked boto3 clients only; real botocore errors from a real network were not generated.
- Logging is checked with pytest's `caplog` (in-process). Behaviour under Uvicorn and Docker log drivers was not re-tested after the change.
- The 502 aborts the scan, so a transient failure in one service hides results from other services. Per-service partial results would be a behaviour change and were out of scope.
- Other routes (`aws_costs`, `connect_aws`, GCP routes) are unchanged; the broad `except Exception` GCP handlers (L5) and the missing global handler remain open items.
- The helper logs an ERROR line through the `app.api.routes` logger. With no logging configuration the root logger uses Python's default last-resort handler (stderr); formatting, rotation and retention are not configured.

---

# CircleCI removal (2026-11-24)

Decision (owner): remove CircleCI completely. **No replacement CI is planned.** Automated checks no longer run on repository changes; backend tests and frontend build/type checks must be run manually (see A2a).

## Changes made
- Deleted `.circleci/config.yml` (823 bytes: job `backend-check` running `pip install -r requirements.txt` and `python -m compileall -q app` on `cimg/python:3.12`; job `frontend-build` running `npm install` and `npm run build` on `cimg/node:22.13`; workflow `validate`).
- Removed the empty `.circleci/` directory.
- `document/claude.md`: roadmap item 0.2 changed to "No CI currently planned; run backend tests and frontend checks manually"; stack table row and repository tree line in Part B annotated as removed (original text kept); NEXT ACTION follow-up line, pending list and risk 10 updated; Part B question 7 annotated as resolved; new "A2a. Manual checks" section; update note in the tracker; this entry.
- Historical records (Part B audit text on CI jobs, Phase 1/2 verification notes, dev-setup section and later logs that mention CircleCI) were kept word for word. They describe the situation at the time they were written.

## Verification
- `.circleci` no longer exists (filesystem check after deletion).
- A search of the repository (excluding `.git`, `node_modules`, `.venv`) for `circleci` and `CIRCLE` finds no configuration; remaining mentions are only in `document/claude.md` history/annotations. The only other match for "circle" is the CSS function `radial-gradient(circle, ...)` in `frontend/app/globals.css`, which is unrelated and untouched.
- No application code, tests, dependencies, Dockerfiles, Docker Compose, deployment configuration, `README.md` or `globals.css` were modified. No Git commands were run, so `git diff --check` was **not** run (it requires Git).

## Remaining limitations and risks
- No automated gate exists. Regressions (including the never-compiled frontend) can be merged unnoticed unless the manual checks are run.
- The CircleCI project, its webhooks, environment variables, contexts and any required status checks on the Git host are outside the repository and were not checked or changed. If the host still requires the CircleCI status check, merges may be blocked until that setting is removed.
- Files that were tracked in Git will show as deleted until committed; commit and push were not performed.

---

# Phase 0.8: frontend install, type check and production build (2026-11-24)

Approved scope: `npm install` in `frontend/` (creating `package-lock.json`, `node_modules/` and build artifacts), `tsc --noEmit`, `next build`. No source, `package.json`, dependency, Docker, ESLint or `.dockerignore` changes. No Git or Docker commands.

## Results (all actually executed, from `frontend/`)
| Step | Command | Result |
|---|---|---|
| 1 | `node --version`, `npm --version` | Node v24.15.0, npm 11.12.1 |
| 2 | `npm install` | **Exit 0.** `added 26 packages, and audited 27 packages in 45s`. Warning: `npm warn deprecated next@15.5.4: This version has a security vulnerability ... CVE-2025-66478`. Footer: `3 vulnerabilities (2 high, 1 critical)`, `5 packages are looking for funding`. |
| 3 | `npm ls --depth=0` | **Exit 0.** `@types/node@24.5.2`, `@types/react-dom@19.1.9`, `@types/react@19.1.13`, `next@15.5.4`, `react-dom@19.1.1`, `react@19.1.1`, `typescript@5.9.2` (exact match to `package.json`) |
| 4 | `.\node_modules\.bin\tsc.cmd --noEmit --incremental false` | **Exit 0, no output** (no type errors) |
| 5 | `$env:NEXT_TELEMETRY_DISABLED="1"; npm run build` | **Exit 0.** Next.js 15.5.4, `Compiled successfully in 5.8s`, `Linting and checking validity of types`, static pages 4/4 generated |

Build output (routes): `/` 4.68 kB (First Load JS 107 kB); `/_not-found` 995 B (103 kB); shared First Load JS 102 kB. Both routes are static (`prerendered as static content`). No warnings or errors were printed by the build.
Resolved versions (read from `node_modules/*/package.json`): **next 15.5.4, react 19.1.1, react-dom 19.1.1, typescript 5.9.2.**

## Windows Application Control
No executable was blocked. The Next.js native compiler ran as part of the build without error.

## Generated files and changes
- Created: `frontend/package-lock.json` (33,850 bytes, `lockfileVersion` 3; includes `@next/swc-win32-x64-msvc` and `sharp` entries), `frontend/node_modules/` (about 328 MB, 26 top-level packages), `frontend/.next/` (about 47 MB; includes `.next/cache/.tsbuildinfo`, `types`, `server`, `static`, `BUILD_ID`, manifests). `node_modules/` and `.next/` are in `.gitignore`; `package-lock.json` is a new file for you to review and commit when approved.
- No `tsconfig.tsbuildinfo` was created in the frontend root.
- Before/after comparison (SHA-256 hashes and diff taken before `npm install`):
  - `package.json`: **unchanged**.
  - `tsconfig.json`: **unchanged** (0 line differences).
  - `next-env.d.ts`: **changed by `next build`** (216 to 268 bytes). One line was added after the existing references: `/// <reference path="./.next/types/routes.d.ts" />`. This is generated by Next.js, not by hand, and was left as is (not reverted). Note that `next-env.d.ts` now references a file inside `.next/`, which is gitignored; a fresh checkout without a build will not have `.next/types/routes.d.ts` until `next build` or `next dev` runs. It is not known whether this affects a standalone `tsc` run on a clean checkout (not tested).

## Security audit finding (new)
`npm audit` (exit 0 for the command; it reports, it does not fail): 3 vulnerabilities, 1 critical (`next`, versions up to 16.3.0-preview.10 affected) and 2 high (`postcss`, `sharp`, both through `next`), with dozens of advisories listed for Next.js (RCE in the React flight protocol, Server Actions, middleware bypass, image optimizer, cache poisoning and others). npm reports a non-major fix at `next@15.5.29` via `npm audit fix --force` (not run; versions were out of scope and the suggested version was not itself verified against the advisories). See risk 12 in the tracker.

## What this does and does not prove
- Proven: the code in `frontend/app/` (including the Phase 1 and 2 frontend fixes) type-checks under `strict` TypeScript and builds into a production bundle with the pinned versions on Node 24.15.0.
- Not proven: runtime behaviour in a browser, API integration, the Docker build (the Dockerfile does `COPY package.json .` and `npm install`, so it ignores the new lockfile, and with no `.dockerignore` a later `COPY . .` would copy the local `node_modules` and `.next` into the image), behaviour on Node 22 (Docker image), lint (no ESLint is installed or configured; the build's lint phase had nothing to run).
- The 1 critical and 2 high audit findings are unresolved. Whether the app is actually exposed to them was not analysed.

## Follow-ups (each needs approval)
1. Decide on the Next.js upgrade (for example to a patched 15.5.x) and run the audit again after it.
2. Add a `.dockerignore` and update the Dockerfile to use the lockfile (`COPY package*.json`, `npm ci`) before building images.
3. Run the app in a browser against a local backend to verify the Phase 1 and 2 frontend behaviour.
4. Decide whether to add ESLint.

---

# Frontend dependency security: audit findings and approved scope (2026-11-24)

Written **before** any dependency change. Results of the implementation are recorded in the next Part C entry.

## Audit findings (read-only follow-up to Phase 0.8; `npm audit`, `npm view`, lockfile and file inspection)
| Package | Installed | Direct? | Severity | Advisories | Affected range |
|---|---|---|---|---|---|
| next | 15.5.4 | Direct | critical | 38 | overall `<=16.3.0-preview.10`; per advisory from `<15.5.7` up to `<=15.5.28` |
| postcss | 8.4.31 | Transitive (via next, exact pin) | high | 4 | `<=8.5.22` (fixed from 8.5.23; latest on npm 8.5.33) |
| sharp | 0.34.5 | Transitive (optional dependency of next) | high | 3 | `<=0.35.5-rc.1` (fixed in 0.35.5, latest 0.35.5) |

- Critical Next.js advisories include the React flight protocol RCE (affects 15.5.0 to 15.5.6; CVE-2025-66478), two image-optimizer RCEs (`<15.5.24`, `<=15.5.27`) and an RCE on Windows-hosted servers (`<15.5.24`). Others cover Server Actions, middleware/proxy bypass, request smuggling, cache poisoning and XSS.
- Latest 15.5.x on npm: **15.5.29** (also npm's `backport` tag). 15.5.0 to 15.5.8 are marked deprecated by npm; 15.5.29 is not. Every Next.js advisory range ends at 15.5.28 or earlier, so 15.5.29 is outside all of them. Latest overall is 16.4.6 (major, not in scope).
- `next@15.5.29` still pins `postcss` exactly to `8.4.31` and allows sharp `^0.34.3 || ^0.35.5`. So upgrading Next.js alone is expected to fix the Next.js advisories only; postcss stays flagged and sharp stays at 0.34.5 unless refreshed or overridden. npm's `fixAvailable: next@15.5.29` for postcss/sharp was judged optimistic (unverified until tested).
- React and React DOM (19.1.1), TypeScript (5.9.2) and the type packages have no advisories; `next@15.5.29` peer range `^18.2 || ^19` is satisfied; engines `node ^18.18 || ^19.8 || >=20` (Node 24.15.0 used).
- Exposure note: the frontend runs `next start` in Docker on a public VM port; the deployed Next.js version was not confirmed (Decision/confirmation needed).
- Generated files: `next-env.d.ts` is tracked in the git index and is rewritten by `next build` (third reference to `.next/types/routes.d.ts`). On a temporary clean copy, `tsc --noEmit` exits 0 without `.next/` (because `skipLibCheck: true`). `package-lock.json` matched `package.json` and contains Linux musl platform entries.

## Approved scope (owner, 2026-11-24)
1. `frontend/package.json`: `next` from `15.5.4` to exactly `15.5.29`.
2. Refresh `frontend/package-lock.json`.
3. Resolve vulnerable transitive `postcss` and `sharp` with patched compatible versions, using the smallest change; npm `overrides` only if necessary, and documented.
4. Keep React, React DOM, TypeScript and type packages unchanged unless a demonstrated compatibility issue requires otherwise.
5. Verify with `npm audit`, `npm ls --depth=0`, `npx tsc --noEmit --incremental false`, `npm run build`.

## Restrictions
No `npm audit fix --force`; no Next.js 16; findings must not be suppressed or ignored; no application source changes; no Dockerfile, `.dockerignore`, `.gitignore` or `next-env.d.ts` changes; no staging, committing, pushing or deployment; existing uncommitted and untracked work preserved.

---

# Frontend dependency security update: results (2026-11-24)

Implements the scope recorded in the previous Part C entry ("Frontend dependency security: audit findings and approved scope"). All numbers below come from commands executed in `frontend/` (Node v24.15.0, npm 11.12.1).

## Versions before and after
| Package | Before | After | How |
|---|---|---|---|
| next | 15.5.4 | **15.5.29** | `package.json` edited (exact pin) |
| @next/env, @next/swc-* (all platforms) | 15.5.4 | 15.5.29 | follows next |
| postcss | 8.4.31 | **8.5.33** | `overrides` in `package.json` (needed, see below) |
| sharp | 0.34.5 | **0.35.5** | `npm update sharp` (lockfile only; within next@15.5.29's allowed range `^0.34.3 || ^0.35.5`; no `package.json` change) |
| @img/sharp-* platform packages | 0.34.5 | 0.35.5 | follows sharp |
| @img/sharp-libvips-* | 1.2.4 | 1.3.4 | follows sharp |
| react / react-dom | 19.1.1 | 19.1.1 | unchanged |
| typescript | 5.9.2 | 5.9.2 | unchanged |
| @types/node / @types/react / @types/react-dom | 24.5.2 / 19.1.13 / 19.1.9 | unchanged | unchanged |

## Was an override needed, and why
- **postcss: yes.** `next@15.5.29` still pins `postcss` exactly to `8.4.31`, which is in the vulnerable range (`<=8.5.22`). After the Next.js upgrade alone, `npm audit` still reported postcss (high) and next (moderate, "depends on vulnerable postcss"), and offered only `npm audit fix --force` leading to Next.js 16.4.6 (a breaking change, out of scope). The smallest fix was `"overrides": { "postcss": "8.5.33" }` in `frontend/package.json` (8.5.33 is the latest 8.5.x release; fixed versions start at 8.5.23). Purpose: force the `postcss` package that `next` depends on to a patched release. Next.js also ships its own compiled copy of PostCSS internally; whether that copy has a separate exposure was not analysed. The build and type check passed with the override.
- **sharp: no override.** `npm update sharp` moved the lockfile to 0.35.5 within the range that Next.js allows. Because this relies on the lockfile, a future install that ignores the lockfile (as the current Dockerfile does with `npm install` and no lockfile copy) could resolve a different sharp version within the allowed range (`^0.34.3 || ^0.35.5`, so possibly the vulnerable 0.34.x).
- Neither `npm audit fix --force` nor Next.js 16 was used. No vulnerability was suppressed or ignored.

## Verification results (all executed)
| Command | Result |
|---|---|
| Step 1: `package.json` next to 15.5.29, `npm install` | exit 0. `npm audit` then: 3 vulnerabilities (1 moderate, 2 high): postcss (4 advisories) and sharp (3), with next flagged only as depending on postcss. All 38 Next.js advisories gone. Installed: next 15.5.29, postcss 8.4.31, sharp 0.34.5. |
| Step 2: `npm update sharp` | exit 0. sharp 0.35.5. `npm audit`: 2 vulnerabilities (1 moderate, 1 high) = postcss and next-via-postcss. |
| Step 3: add `overrides.postcss`, `npm install` | exit 0, `found 0 vulnerabilities`. postcss 8.5.33. |
| `npm prune` | exit 0 (no effect on the two extraneous packages below) |
| `npm ci` (clean reinstall from the new lockfile, as a reproducibility check) | exit 0, `added 28 packages, and audited 29 packages in 38s`, `found 0 vulnerabilities`. `package.json` and `package-lock.json` were byte-identical before and after (hashes compared). |
| **`npm audit` (final)** | **exit 0: `found 0 vulnerabilities`.** No remaining advisories. |
| **`npm ls --depth=0`** | exit 0. next@15.5.29, react@19.1.1, react-dom@19.1.1, typescript@5.9.2, @types/node@24.5.2, @types/react@19.1.13, @types/react-dom@19.1.9, plus two entries marked `extraneous`: `@emnapi/runtime@1.11.3` and `@img/sharp-wasm32@0.35.5` (see "Compatibility notes"). |
| **`npx --no-install tsc --noEmit --incremental false`** | **exit 0**, no output |
| **`npm run build`** (`NEXT_TELEMETRY_DISABLED=1`) | **exit 0.** Next.js 15.5.29, `Compiled successfully in 5.5s`, 4/4 static pages. `/` 4.68 kB, First Load JS 107 kB (unchanged from before); `/_not-found` 995 B, 104 kB (was 103 kB); shared First Load JS 103 kB (was 102 kB). No warnings or errors. |

## Files changed
- `frontend/package.json`: `next` `15.5.4` to `15.5.29`; added `"overrides": { "postcss": "8.5.33" }`. Nothing else.
- `frontend/package-lock.json`: refreshed (57 to 59 package entries; next, @next/* and sharp families and postcss versions changed as listed above). The file was created in Phase 0.8 and is still untracked in Git.
- Generated and ignored by `.gitignore`: `frontend/node_modules/` (reinstalled by `npm ci`), `frontend/.next/` (rebuilt).
- **Not changed:** application source, `tsconfig.json`, `next-env.d.ts` (it already had the third reference added by the Phase 0.8 build and was byte-identical before and after this task), Dockerfile, `.gitignore`, `README.md`. No `.dockerignore` was created. No Git commands were run; nothing staged, committed or pushed.
- `document/claude.md`: previous entry (findings and scope), this entry, risk 12 marked resolved.

## Compatibility notes and remaining concerns
- **Extraneous packages (explained by the post-update audit below):** `npm ls` still reports `@emnapi/runtime@1.11.3` and `@img/sharp-wasm32@0.35.5` as `extraneous`, and a clean `npm ci` installs them. See "Post-update verification" for the evidence; they are cosmetic, are not required by the installed dependency tree and were deliberately not changed.
- **Docker is not covered by this change.** The Dockerfile still does `COPY package.json .` and `npm install` (no lockfile), so images built from it do not use the pinned lockfile, and the `postcss` override only applies when npm reads `package.json` (it does), while the sharp 0.35.5 pin depends on the lockfile. Dockerfile and `.dockerignore` changes remain pending approval.
- **Deployment:** any already-deployed frontend (the VM's version is unknown) still runs whatever was built earlier. A rebuild and redeploy are needed; none was done.
- **Audit is time-dependent.** A clean result on 2026-11-24 does not guarantee future results; re-run `npm audit` periodically.
- **Runtime behaviour not tested.** The app was compiled, not run in a browser. The Next.js 15.5.4 to 15.5.29 patch update and the PostCSS minor override passed the type check and production build only.
- `next-env.d.ts` is still tracked and regenerated by builds (previous recommendation to untrack and gitignore it is pending approval).

## Post-update verification (read-only audit, 2026-11-24, after the implementation above)
Method: file contents were read and compared directly; no install, audit, build, Git command or file change was run for this check except read-only `npm ls` and `npm explain`. Byte-level comparison was possible only where a baseline hash or exact text had been recorded earlier in this document's work; other comparisons are marked.

### 1. Files compared
| File | Comparison and result | Strength |
|---|---|---|
| `frontend/package.json` | Rebuilt the exact original text from the recorded listing (CRLF, trailing newline); its SHA-256 reproduced the hash recorded before the change (`B6C6E22F3D6D...`). The expected result "original with only `next` changed to 15.5.29 and `"overrides": {"postcss": "8.5.33"}` added" was then built and its hash **equals the current file's hash**. | Byte-exact |
| `frontend/package-lock.json` | Root entry lists `next=15.5.29`, `react=19.1.1`, `react-dom=19.1.1` and dev dependencies `@types/node=24.5.2`, `@types/react=19.1.13`, `@types/react-dom=19.1.9`, `typescript=5.9.2`, matching `package.json`. npm does not record `overrides` in the lockfile root, so the override is checked through its effect: only one `postcss` entry exists, version 8.5.33. Resolved: next 15.5.29, sharp 0.35.5, postcss 8.5.33, react and react-dom 19.1.1, typescript 5.9.2. All 59 entries have `integrity`, all `resolved` URLs are on `registry.npmjs.org`, no `link` entries, no nested copies of next/react/react-dom/typescript/postcss/sharp. `node_modules/.package-lock.json` and the installed `node_modules/*/package.json` report the same versions for the nine packages checked. | Direct inspection; **no pre-update lockfile copy exists any more**, so "no unrelated changes" rests on the recorded before/after version diff from the implementation run plus the current package list (below) |
| `frontend/next-env.d.ts` | SHA-256 prefix `F4E8976C19FC` equals the hash recorded just before the security update (state after the Phase 0.8 build, three `reference` lines including `./.next/types/routes.d.ts`). | Byte-exact against recorded hash prefix (12 hex digits) |
| `frontend/tsconfig.json` | SHA-256 prefix `5AB516B69F184D15` equals the hash recorded before Phase 0.8 and the build in that phase. | Byte-exact against recorded hash prefix (16 hex digits) |
| `frontend/Dockerfile` | 16 lines identical to the text recorded in the Phase 0.8 audit (`COPY package.json .`, `RUN npm install`, `COPY . .`, build arg, `RUN npm run build`, `CMD ["npm", "start"]`); size 242 bytes as recorded. | Exact line content against recorded text; no recorded hash |
| `frontend/.gitignore` | Does not exist. | Direct check |
| root `.gitignore` | 8 lines identical to the text recorded earlier (`node_modules/`, `.next/`, `__pycache__/`, `*.pyc`, `.env`, `.env.*`, `!.env.example`, `.venv/`); size 81 bytes as recorded. | Exact line content against recorded text |
| `frontend/next.config.ts` | 109 bytes as recorded earlier (not hashed). | Size only |
| `frontend/app/*` | Modification times (12:59 to 13:28) precede all dependency work (15:25 onwards). No content baseline from just before the security update was recorded, so unchanged-ness of `page.tsx`, `layout.tsx` and `globals.css` is **corroborated by timestamps only, not proven**. `layout.tsx` is 376 bytes as recorded originally. | Weak (timestamps) |
| `document/claude.md` | Only file edited by this audit. | n/a |

### 2. Confirmed versions
- Direct pins in `package.json`: next **15.5.29** (exact), react 19.1.1, react-dom 19.1.1, typescript 5.9.2, @types/node 24.5.2, @types/react 19.1.13, @types/react-dom 19.1.9, `overrides.postcss` **8.5.33** (exact). Installed and lockfile versions agree: postcss 8.5.33, sharp 0.35.5.
- The 24 non-platform package names in the lockfile are all explained: next family (`@next/env`, `@swc/helpers`, `caniuse-lite`, `styled-jsx`, `client-only`, `postcss`, `nanoid`, `picocolors`, `source-map-js`), react family (`react`, `react-dom`, `scheduler`), sharp family (`sharp`, `detect-libc`, `semver`, `@emnapi/runtime`, `tslib`), types (`@types/node`, `@types/react`, `@types/react-dom`, `csstype`, `undici-types`) and `typescript`. 27 `@img/*` and 8 `@next/swc-*` platform entries. No unexpected package appears. The two entries added since Phase 0.8 (57 to 59) could not be individually identified because the old lockfile copy is gone; they belong to these families.

### 3. Generated artifacts (all untouched by this audit)
| Artifact | Status |
|---|---|
| `frontend/node_modules/` | Present, about 340.8 MB, 23 visible top-level directories (installed by `npm ci`). Ignored by the root `.gitignore`. |
| `frontend/.next/` | Present, about 53 MB. `BUILD_ID` was written at 15:36:55, after the final lockfile (15:35:08) and `package.json` (15:34:42), so the build ran against the final dependency state. Prerendered routes: `/` and `/_not-found`; static files `index.html` and `_not-found.html`. Ignored by the root `.gitignore`. |
| TypeScript build info | Only `frontend/.next/cache/.tsbuildinfo` (about 108 KB), inside the ignored `.next/`. No `tsconfig.tsbuildinfo` in the frontend root. |
| `frontend/package-lock.json` | Intended deliverable (34,749 bytes, lockfile version 3), not an accidental artifact. |
| Logs and temporary files | None found in `frontend/` outside `node_modules` and `.next` (searched for `*.log`, `*.tmp`, `.npmrc`, `npm-debug*`, `*.orig`, `*.bak`, `*.swp`). npm's own logs are outside the repository (12 files in the user's npm cache `_logs` folder). |
| Repository root | Contains only `.env.example`, `.gitignore`, `docker-compose.yml`, `README.md` (plus directories). |
| `next-env.d.ts` | Last written 15:25:25 (Phase 0.8 build). The security-update build did not rewrite it. Hash matches the post-Phase-0.8 baseline. Still tracked in Git per the earlier index check; the decision to untrack and gitignore it remains **pending**. |

### 4. The two extraneous packages: still present, and why
- `npm ls` (read-only, run during this audit): `@emnapi/runtime@1.11.3 extraneous` and `@img/sharp-wasm32@0.35.5 extraneous`; `npm explain @img/sharp-wasm32` also reports `extraneous`.
- Evidence they are not required by the installed tree: the lockfile lists them as dependencies only of `@img/sharp-freebsd-wasm32` (os `freebsd`) and `@img/sharp-webcontainers-wasm32` (cpu `wasm32`); neither of those is installed on this machine. `@emnapi/runtime` is required only by `@img/sharp-wasm32`. No other installed package depends on `@emnapi/runtime` (searched installed manifests to depth 3). Installed `sharp/lib/*.js` contains no reference to `wasm32`; sharp uses its platform package (`@img/sharp-win32-x64` here).
- Why they are installed anyway: the `@img/sharp-wasm32` and `@emnapi/runtime` manifests carry no `cpu`/`os` restriction, so npm installs them whenever the lockfile lists them as optional, even without an installed parent. This is an interpretation of the lockfile and manifest data; npm's design intent for these entries was not verified.
- Conclusion: cosmetic and not needed at runtime on this machine; **not changed** (as instructed). No security finding is associated with them (`npm audit` reported 0 vulnerabilities).

### 5. Security-update evidence
Re-observed in this audit: `npm ls` for the two packages exited 0; installed versions equal lockfile versions (above); `.next` exists with a build ID newer than the final lockfile; installed Next.js is 15.5.29.
**Not re-run, taken from the implementation run recorded above:** `npm audit` (0 vulnerabilities), `npm ci` (exit 0, lockfile and `package.json` unchanged by it), `npm ls --depth=0` (exit 0), `tsc --noEmit` (exit 0), `npm run build` (exit 0, Next.js 15.5.29, 4 of 4 static pages). The "4 of 4" figure comes from the build log; the artifacts only show two prerendered routes and two HTML files, so the number four could not be reproduced from files. The audit result is time-dependent.

### 6. Remaining limitations and pending work
- The Next.js version running on the deployed VM is unknown, and no Docker rebuild or deployment was done.
- The app was never run in a browser; only compiled and type-checked.
- The Dockerfile still uses `COPY package.json .` and `npm install` (no lockfile), so images do not use the lockfile; `.dockerignore` does not exist. **Pending, not started.**
- Untracking and gitignoring `next-env.d.ts` (and `*.tsbuildinfo`): **pending decision.**
- Baseline gaps: no pre-update copy of `package-lock.json` or of `frontend/app/*`; `next.config.ts` compared by size only.

---

# Frontend Docker build improvements (2026-11-24)

Scope (owner-approved): create `frontend/.dockerignore`, update `frontend/Dockerfile` to use the lockfile and `npm ci`, update this document. Nothing else. This implements the "Docker preparation" items that were pending in the previous Part C entries; the `next-env.d.ts` untracking decision remains pending.

## Inspected before changing
- `frontend/Dockerfile` (16 lines, CRLF): `FROM node:22-alpine`, `WORKDIR /app`, `COPY package.json .`, `RUN npm install`, `COPY . .`, `ARG NEXT_PUBLIC_API_URL=http://localhost:8000`, `ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL`, `RUN npm run build`, `EXPOSE 3000`, `CMD ["npm", "start"]`.
- `docker-compose.yml` (not modified): frontend `build.context: ./frontend`, `build.args: NEXT_PUBLIC_API_URL=http://34.93.14.133:8000`, same value under `environment` (runtime value has no effect on the already-built bundle), port 3000, `depends_on: backend`.
- `frontend/package.json` scripts: `dev`, `build` (`next build`), `start` (`next start`). `frontend/package-lock.json` exists (lockfile version 3). Both are unchanged by this task (hash prefixes before and after: lockfile `625DA5685E2D3C2B`, package.json `998654C234C2E04A`).

## Changes
1. `frontend/Dockerfile`, only these two lines changed:
   - `COPY package.json .` became `COPY package.json package-lock.json ./`
   - `RUN npm install` became `RUN npm ci`
   Everything else is identical: base image, `WORKDIR`, `COPY . .`, the `ARG`/`ENV` for `NEXT_PUBLIC_API_URL` (default `http://localhost:8000`, overridden by the compose build arg), `RUN npm run build`, `EXPOSE 3000`, `CMD ["npm", "start"]`. Line endings stay CRLF (16 CRLF lines, 0 LF-only), no BOM.
2. `frontend/.dockerignore` (new, 16 entries, LF line endings): `node_modules`, `.next`, `out`, `build`, `coverage`, `*.tsbuildinfo`, `npm-debug.log*`, `.env*`, `.git`, `.gitignore`, `Dockerfile`, `.dockerignore`, `*.md`, `.vscode`, `.idea`, `.DS_Store`.
3. `document/claude.md`: this entry, plus an update note on risk 12 in Part A.

## Purpose
- `npm ci` installs exactly what the lockfile pins (including `sharp` 0.35.5 and `postcss` 8.5.33) and fails if `package.json` and the lockfile disagree, instead of resolving new versions at build time.
- `.dockerignore` keeps the host's `node_modules` (about 341 MB, Windows binaries) and `.next` (about 53 MB) out of the build context, so `COPY . .` can no longer overwrite the container's Linux `node_modules` with host files. It also keeps `.env*` files from being copied into the image.

## Verification performed (static, no Docker or install commands)
- Dockerfile content shows `COPY package.json package-lock.json ./` and `RUN npm ci`; no `npm install` remains; `ARG`/`ENV`/`RUN npm run build`/`CMD` lines unchanged.
- `.dockerignore` read back: 16 entries, identical to the requested list and order.
- Context check against the files in `frontend/`: `package.json`, `package-lock.json`, `next-env.d.ts`, `next.config.ts`, `tsconfig.json` and `app/` are **not** matched by any entry (they stay in the build context). Matched at the context root: `.next`, `node_modules`, `.dockerignore`, `Dockerfile`. (Docker still uses the Dockerfile itself even though it is excluded from the copied context; that is Docker behaviour from general knowledge, not tested here.)
- From the earlier lockfile inspection: the lockfile contains the Linux musl entries needed on Alpine (`@next/swc-linux-x64-musl` 15.5.29, `@img/sharp-linuxmusl-x64` 0.35.5), so `npm ci` should find them.
- `package.json` and `package-lock.json` hash prefixes unchanged. `next-env.d.ts` and the root `.gitignore` were not touched.

## Not tested (still needed)
- **No Docker build has been run.** It is unknown whether `npm ci` succeeds on `node:22-alpine` (npm version in that image was not checked; lockfile v3 and `overrides` need a reasonably recent npm), or whether `npm run build` succeeds inside the container. The only successful build so far was on Windows with Node 24.15.0.
- The `.dockerignore` effect (smaller context, no host `node_modules` in the image) was not measured.
- Whether `docker compose up --build` produces a working frontend that reaches the backend at the configured API URL.
- The two lockfile entries that npm reports as `extraneous` (`@emnapi/runtime`, `@img/sharp-wasm32`) will be installed by `npm ci` as on Windows; expected to be harmless on Alpine, not verified.
- Remaining Docker improvements not made (out of scope): multi-stage build, non-root user, pinned base image digest, runtime-configurable API URL. The backend Dockerfile and `docker-compose.yml` are unchanged.
- Pending decision (unchanged): untrack and gitignore `next-env.d.ts`.
- Deployed VM version still unknown; no deployment performed.

---

# Frontend Docker verification attempt: blocked, Docker engine not running (2026-11-24)

> **Update 2026-11-26:** superseded. Docker was later available and the build and verification were completed; see "Frontend Docker build and verification results (2026-11-26)" below. The text of this entry is kept as the record of the 2026-11-24 attempt.

Scope: build the frontend image and verify the Docker changes from the previous entry. The first step was to check Docker availability; the build was **not started** because Docker was unavailable.

## Commands executed and actual results
| Command | Result |
|---|---|
| `Get-Command docker` | CLI found at `C:\Program Files\Docker\Docker\resources\bin\docker.exe` |
| `docker --version` | `Docker version 29.6.2, build dfc4efb` |
| `docker compose version` | `Docker Compose version v5.3.1` |
| `docker version --format "client={{.Client.Version}} server={{.Server.Version}} ..."` | `client=29.6.2 server=` (empty), exit 1. Error: `failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine; check if the path is correct and if the daemon is running: open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified.` |

## Outcome
- Docker CLI 29.6.2 and Compose v5.3.1 are installed, but the **Docker Desktop Linux engine is not running** (its named pipe does not exist), so no image can be built or inspected. Engine version and OS/architecture could not be recorded.
- Nothing was built, started, stopped or recreated. No files other than this document were changed; no Git commands were run.
- Not done and therefore still **unverified**: `npm ci` and `npm run build` inside `node:22-alpine`, exclusion of host `node_modules`/`.next`/`.env*` from the image, exposed port 3000, and the `npm start` command in the image metadata.

## What is needed to continue
1. Start Docker Desktop (or another Docker engine) on this machine and wait until `docker version` shows a server version. Starting it was not part of the approved scope and was not attempted.
2. Re-approve the verification. Planned commands (read-only apart from creating a new image): record `docker version` and `docker compose version`; `docker compose build frontend` (builds only the frontend image using the existing configuration, without starting containers); then inspect the image with `docker image inspect` (ExposedPorts, Cmd, Env names only) and `docker run --rm --entrypoint ...` style listings of `/app` to confirm no host `node_modules`, `.next` or env files were copied. Known side effect to expect: Docker may pull `node:22-alpine` and write build cache and a new local image.
3. Possible obstacles (not yet observed): the same Windows Application Control policy that blocked `pip.exe`, WSL/virtualisation settings, registry access to pull `node:22-alpine`.

---

# Frontend Docker build and verification results (2026-11-26)

**Source of these results:** the project owner reported the outcome of the Docker build and image inspection. They are recorded here as supplied; this agent did not run the build or the inspection commands in this session and did not re-observe the values. Only the items listed under "Verified results" are recorded as confirmed. The Docker changes themselves (`frontend/Dockerfile` using `COPY package.json package-lock.json ./` and `npm ci`; `frontend/.dockerignore` with 16 entries) are described in "Frontend Docker build improvements (2026-11-24)" above and were not changed.

## Verified results (as reported)
| Area | Result |
|---|---|
| Docker Engine | Connected successfully using the `desktop-linux` context (the engine problem recorded on 2026-11-24 is resolved). |
| Base image | `node:22-alpine` pulled successfully. |
| `npm ci` | Completed successfully with **npm 10.9.9** (the npm version shipped in the image). 29 packages installed; 0 vulnerabilities reported. |
| `npm run build` | Succeeded with **Next.js 15.5.29**. Type checking passed and static page generation completed **4 of 4**. |
| Image | `cloud-cost-optimazation-frontend:latest` created. |
| Image configuration | Working directory `/app`. Exposed port `3000/tcp`. Startup command (Cmd) `npm start`. Entrypoint `docker-entrypoint.sh` (the entrypoint script that ships with the Node base image, not defined in this project's Dockerfile). |
| Image contents | The image filesystem contains the expected application files, installed dependencies and the `.next` build output. |
| Environment files | No `.env*` files were found within `/app` at depth 2. |
| Build context | 70.90 KB transferred. |
| Image size | Docker reported image size 973 MB; content size 265 MB. |

## What this confirms
- The Dockerfile change works: `npm ci` with the lockfile succeeds on `node:22-alpine` (Node 22 line, npm 10.9.9), and the production build passes inside the container with the pinned Next.js 15.5.29. This was previously only proven on Windows with Node 24.15.0.
- The `.dockerignore` appears effective at limiting the build context: 70.90 KB was sent, compared with roughly 340 MB of host `node_modules` and 53 MB of `.next` that would have been included without it. (The comparison uses sizes measured earlier on 2026-11-24; the exact context contents were not listed.)
- No `.env*` files are present in `/app` to depth 2 in the image.

## Pending work and limits (not tested; do not treat as done)
- **Docker Compose integration has not been tested:** `docker compose up`, the frontend service starting alongside backend and database, and the compose build arguments in practice.
- **Backend connectivity has not been tested:** whether the running frontend container reaches the backend API, CORS behaviour, and the value baked in through `NEXT_PUBLIC_API_URL` (the API URL actually embedded in the built bundle was not checked).
- **No application container was started from the image,** so runtime behaviour is unverified: that `npm start` serves on port 3000, that the page loads, and any runtime errors. The port and command were confirmed from image metadata only.
- The `.env*` check covered `/app` to depth 2 only. Other ignored items (`node_modules` from the host, `.next` from the host, `.git`, markdown files, editor folders) were not individually reported as verified absent; the host `node_modules` and `.next` were expected to be excluded by `.dockerignore`, and dependencies and `.next` in the image are those produced inside the build.
- The two lockfile entries reported by npm on Windows as `extraneous` (`@emnapi/runtime`, `@img/sharp-wasm32`) were not checked inside the image; installed package count (29) was reported but not compared with the Windows install.
- Image size is large (973 MB reported; 265 MB content). A multi-stage build, a non-root user and base-image pinning remain unimplemented ideas, out of scope so far.
- The deployed VM's Next.js version is still unknown; nothing was deployed.
- Decision still pending: untrack and gitignore `next-env.d.ts`.
- Not verified here: no re-run of `npm audit` was done in this step; the "0 vulnerabilities" figure is the `npm ci` summary reported from the image build.

---

# AWS temporary (STS) credential support (2026-11-26)

Based on the read-only audit of the same day. Scope: `backend/app/api/routes.py`, `frontend/app/page.tsx`, new test file. No Docker, Compose, CI, IAM or dependency changes. No Git staging, commits, pushes or deployments. No image was rebuilt and no container was started.

## Background (verified in code before the change)
- The AWS form collected only Access Key ID, Secret Access Key and Region; the request model and `boto3.Session` creation had no session token. Access key IDs starting with `ASIA` are temporary STS credentials, which AWS accepts only together with the matching session token.
- A connect failure of any kind (`ClientError` or `BotoCoreError`) returns HTTP 401 with a generic message, so the observed 401 was consistent with the missing token but the AWS error code is not logged or returned. The exact AWS error was **not** observed.

## Changes
**Backend (`backend/app/api/routes.py`)**
- `AWSConnectionRequest` gained `session_token: str | None = None` (line 31, optional).
- The central `aws_session()` factory now passes `aws_session_token=request.session_token or None` (line 39). An empty string or null is treated as absent, so long-term IAM keys (`AKIA...`) work as before.
- All AWS clients already come from `aws_session()` (STS in `connect_aws`, Cost Explorer through `cost_client`, EC2, CloudWatch and RDS in `aws_recommendations`), so the token reaches every client without further changes. No new AWS calls, no write operations, no IAM changes. The validation-error handler in `main.py` was not changed and continues to strip submitted values.

**Frontend (`frontend/app/page.tsx`)**
- New `sessionToken` state (line 82), held in React state only. No `localStorage`, `sessionStorage`, cookie or `indexedDB` use was added (a search found only a code comment mentioning them).
- New optional password input labelled "Session Token" (`autoComplete="off"`) between the Secret Access Key and Region fields (line 257).
- The payload includes `session_token` only when the trimmed value is non-empty (lines 118-121).
- A hint (`role="status"`) appears when the Access Key ID starts with `ASIA` and no token is entered (lines 260-261). The Connect button is not blocked by it.
- The token is cleared in the same `finally` block as the secret, after every attempt (line 147).
- `FIELD_LABELS` has `session_token: "Session Token"` (line 37), so validation errors on that field show a readable label.

**Tests (new `backend/tests/test_aws_session_token.py`, 8 tests, all values fabricated, `boto3.Session` replaced by a recording fake)**
1. Temporary credentials: `boto3.Session` receives exactly `aws_access_key_id`, `aws_secret_access_key`, `aws_session_token`, `region_name`; the response and captured logs contain neither the token nor the secret.
2. Long-term credentials without a token still return 200 and the session gets `aws_session_token=None`.
3. `null` and empty-string tokens are treated as absent.
4. `/connect`, `/costs` and `/recommendations` each create their session with the token (3 sessions, all carrying it) and use the STS, Cost Explorer, EC2 and RDS clients.
5. An authentication failure (fake `ClientError` whose message contains the token and secret) returns the generic 401 and neither response nor logs contain them.
6. A wrongly typed token (JSON object) returns 422 with only `loc`/`msg`/`type`, no token, secret or key ID, and `session_token` in `loc`.
7. A missing secret with a token present returns 422 and does not echo the body.
8. Malformed JSON containing a token fragment returns 422 without echoing it.

## Verification results (executed 2026-11-26)
| Check | Result |
|---|---|
| `python -m pytest -v` in `backend/` (venv Python 3.12.10, pytest 9.2.0) | **20 passed, 0 failed, 1 warning** (the known third-party anyio deprecation warning), 1.36 s. 8 new tests plus the 12 existing ones. |
| `npx --no-install tsc --noEmit --incremental false` in `frontend/` | exit 0, no output |
| `npm run build` in `frontend/` (`NEXT_TELEMETRY_DISABLED=1`) | exit 0, Next.js 15.5.29, compiled successfully, 4 of 4 static pages; `/` is now 4.79 kB (was 4.68 kB), First Load JS 108 kB |
| `package.json`, `package-lock.json`, `next-env.d.ts` before and after the frontend checks | hash prefixes unchanged |
| `git diff --check` | exit 0, no output |
| Line endings | `routes.py` and `page.tsx` remain all-CRLF (0 LF-only lines) |

## Files changed
- Modified: `backend/app/api/routes.py`, `frontend/app/page.tsx`, `document/claude.md`.
- Created: `backend/tests/test_aws_session_token.py`.
- Generated and ignored: `frontend/.next/` was rebuilt by `npm run build`.
- Other files in the working tree (`.circleci` deletion, `main.py`, `Dockerfile`, `globals.css`, `next-env.d.ts`, `package.json`, requirements-dev, other test files, `.dockerignore`, `package-lock.json`, `document/`) were pre-existing changes and were not touched by this task.

## Pending (not done, not verified)
- **No real AWS verification.** Nothing was tested against real STS credentials: whether an `ASIA` key plus its session token authenticates, and whether Cost Explorer, EC2, CloudWatch and RDS calls succeed with them. All results above use mocks. The root cause of the earlier 401 is therefore still unconfirmed against the real account.
- **No Docker verification.** The frontend and backend images were not rebuilt or started with these changes; the running or built images (including `cloud-cost-optimazation-frontend:latest`) do not contain this change. Compose integration and backend connectivity remain untested.
- **No browser test** of the new field or hint.
- Temporary credentials **expire**; an expired token is not distinguished from other failures (connect still returns the generic 401, and `/costs` returns the generic 400 for `ExpiredToken`). A clearer error mapping and logging only the AWS error code remain optional follow-ups.
- The token is sent with every request (3 per analysis), like the secret key, over whatever transport the deployment uses (plain HTTP in the current configuration).

---

# Cloud Intelligence Workbench UI: approved implementation plan (2026-11-26)

Written **before** any code change, as required by the project workflow (A2). Status at the time of writing: plan approved by the owner; implementation proceeds in controlled stages, each needing explicit approval before the next starts.

## Reference design (inspected, not modified)
- File: `C:\Users\devas\Downloads\cloud_intelligence_workbench.html` (2,821 lines, 165,334 bytes). Self-contained prototype using Tailwind, Lucide and Chart.js from CDNs, Inter and JetBrains Mono from Google Fonts, `innerHTML` templates and one global `state` object.
- **All data in it is synthetic** (three fabricated accounts with hard-coded spend, resources, anomalies, savings, AI replies, workload percentiles, a dependency graph and migration costs; it labels itself "DEMO DATA"). None of it may be ported as data.
- Ten views: Investigate, Services, Resources, Workload Intelligence, Architecture Explorer, Opportunities, AI Investigation, Migration Architect, Reports, Accounts & Scans. Plus header (account/region selectors, search, last scan, notifications), sidebar with coverage meter, resource slide-over drawer and toast.
- Visual tokens: base `#0b0f14`, panel `#11161f`, elevated `#161d29`, border `#232c3d`, text `#e6edf3` / `#8b949e` / `#6e7681`, accents cyan `#22d3ee`, blue `#3b82f6`, amber `#f59e0b`, green `#10b981`, red `#ef4444`; 4px radius; dense tables; monospace numerics.

## Existing frontend (verified before the plan)
One page (`app/page.tsx`, 360 lines) holding types, API helpers, connect logic and the wizard UI; `app/layout.tsx`; `app/globals.css`. Dependencies: next 15.5.29, react and react-dom 19.1.1 only. Backend contract used: `POST /api/cloud/{aws|gcp}/connect`, `/costs`, `/recommendations`. Cost response `{period, total, currency, services[], daily[], source, note}`; scan response `{findings[], scan_status[], supported_checks[], note}`; each finding has `id, service, title, detail, action, risk, estimated_monthly_saving` (always `null` today).

## Owner decisions (2026-11-26)
1. Styling: **hand-written CSS with design tokens, no new dependencies** (no Tailwind).
2. Fonts: **system fonts** (no network fetch at build).
3. Product name: **Cloud Intelligence Workbench**.
4. Navigation: **show all ten items**; unsupported ones are clearly marked **Planned** with their current limitations.
5. The landing wizard is **replaced by the Accounts connection experience**; Connect Account must stay easily accessible.
6. This plan is recorded here before coding; existing documentation is preserved.

## Requirements and constraints
- Preserve AWS and GCP connection logic and API contracts exactly, including the AWS session token, the `ASIA` hint, credential clearing (secret and token after every AWS attempt; GCP key after every GCP attempt), provider-tagged results (no AWS data under GCP), the Azure unavailable guard and safe API error messages.
- No demo data or fabricated metrics. Do not claim scan coverage, historical scan times, IAM permissions or resource details that the backend cannot verify. All cloud operations stay read-only. No new backend capabilities. Docker and deployment configuration stay unchanged. No new dependencies. No credential persistence in browser storage. Render data through React (never `innerHTML`).

## Data mapping (what can be real)
| View | Real data available now | Not available (placeholder, labelled) |
|---|---|---|
| Investigate | MTD total, daily trend, services by cost, finding count/top findings, completed checks from `scan_status`, connected account identity, client-side last-analysis time | previous-period variance, forecast, anomalies, baseline, resource counts, coverage percentages, waterfall |
| Services | service name, MTD cost, share of total | previous period, delta, regions, resource counts, history, usage types |
| Resources | only resources flagged by the checks (id, service, scan region, risk, detail) | full inventory, cost, configuration, CPU, tags, state |
| Opportunities | title, service, risk, detail, suggested action | savings (null), confidence, category, config diff, impact analysis, structured evidence |
| Reports | browser-side CSV/JSON of cost by service, daily spend, findings, scan status | anything needing history or inventory |
| Accounts & Scans | connect forms, current session status, real `scan_status`, a permission list limited to what the code is known to call | multiple saved accounts, scan history, verified IAM state |
| Workload Intelligence, Architecture Explorer, AI Investigation, Migration Architect | none | Planned pages stating what each requires |

Deliberate differences from the prototype: one connected account (no switcher of fake accounts), scan region shown read-only, DEMO DATA badge removed, notifications limited to real scan notices, no canned AI replies or migration figures, currency from the API, no `innerHTML`.

## Planned file layout
New: `frontend/lib/types.ts`, `lib/api.ts`, `lib/providers.ts`, `lib/format.ts`, `lib/export.ts` (later stage), `state/useCloudConnection.ts` (Stage 1) and `state/WorkbenchContext.tsx` (later), `components/shell/*`, `components/ui/*`, `components/charts/TrendChart.tsx`, `components/icons.tsx`, `components/connect/*`, `app/(workbench)/layout.tsx` and ten `app/(workbench)/<view>/page.tsx`. Modified later: `app/page.tsx` (redirect), `app/layout.tsx`, `app/globals.css`. Never touched: `package.json`, `package-lock.json`, `tsconfig.json`, `next.config.ts`, `next-env.d.ts`, Dockerfile, `.dockerignore`, `docker-compose.yml`, any backend file.

## Stages (each needs explicit owner approval to start)
1. **Stage 1: extraction only.** Update this document; move types, API helpers, provider list, formatter and connection logic out of `page.tsx` with no behaviour or UI change.
2. Stage 2: theme CSS, shell (header, sidebar, drawer, toast), icons and UI primitives.
3. Stage 3: Accounts (connect forms, session and scan status) and Investigate.
4. Stage 4: Services, Resources, Opportunities and Reports from real data.
5. Stage 5: Planned pages (Workloads, Architecture, AI, Migration) with explicit limitation notices.
6. Stage 6: responsive and accessibility pass, `tsc`, production build, credential-storage check, final report.

## Verification approach
No frontend test runner exists and none will be added. Verification is `tsc --noEmit`, `npm run build`, source review of preserved behaviour, and a manual browser review by the owner (visual fidelity cannot be verified by the agent). Real-account behaviour and Docker/Compose behaviour remain untested.

---

# Workbench UI Stage 1: logic extraction results (2026-11-26)

Scope: extract types, API helpers, provider list, formatter and connection logic from `frontend/app/page.tsx` into reusable files with **no behaviour or UI change**. Stage 2 and later have **not** started and need explicit approval.

## Files
- **Created:** `frontend/lib/types.ts` (Provider, ServiceCost, DailyCost, Finding, CostData, ScanData), `frontend/lib/api.ts` (`API`, `FIELD_LABELS`, `apiErrorMessage`, `readJson`), `frontend/lib/providers.ts` (`PROVIDERS`, `isAvailable`), `frontend/lib/format.ts` (`money`), `frontend/state/useCloudConnection.ts` (hook holding the connection state and the AWS/GCP connect functions).
- **Modified:** `frontend/app/page.tsx` (now imports the above; the wizard state `step` stays in the page; the JSX is unchanged), `document/claude.md`.
- **Unchanged (hash prefixes identical before and after):** `app/layout.tsx`, `app/globals.css`, `package.json`, `package-lock.json`, `tsconfig.json`, `next-env.d.ts`, `Dockerfile`, `.dockerignore`. No backend, Docker Compose or other file touched. No new dependency.

## How behaviour was preserved
- The code was moved programmatically by line ranges, not retyped. Verified by line-for-line comparison against a copy of the original `page.tsx`: the 121 lines of state and connect logic in the hook are identical to the original (minus the `step` state, which stays in the page); the 153 lines of JSX and derived values in the page are identical; the API helper functions, `FIELD_LABELS` and the types are identical apart from the added `export` keyword; `money` is identical apart from de-indentation and `export`.
- `connectAWS` and `connectGCP` keep their request payloads (including the optional `session_token` sent only when the trimmed value is non-empty), endpoints, parallel cost and scan calls, error handling (`apiErrorMessage`, `readJson`), results tagged by provider, provider-selection guard, and credential clearing (secret and token after every AWS attempt, GCP key after every GCP attempt).
- No API payload or response-handling change was made. No browser storage is used (the only match for those terms is a code comment).

## Verification (executed)
- `npx --no-install tsc --noEmit --incremental false`: exit 0.
- `npm run build` (Next.js 15.5.29): exit 0, 4 of 4 static pages. Route `/` is 5.09 kB (was 4.79 kB) with the same 108 kB First Load JS; the small increase comes from the code now living in several modules (the code itself is identical).
- `git diff --check`: exit 0.
- Not verified: behaviour in a browser, real AWS/GCP calls, Docker. The refactor is expected to behave exactly as before because the logic is byte-identical, but it has not been exercised in a browser.

## Notes and risks
- `useCloudConnection` currently returns everything the page uses and does not expose `setProvider` or the raw result setters. Stage 2 is expected to wrap it in a context so the shell and all pages share one session.
- The frontend line endings are CRLF; the new files were written with CRLF to match.

---

# Workbench UI Stage 2: shared UI foundation results (2026-11-26)

Scope (owner-approved): theme and design tokens, responsive shell, header and sidebar, icons, basic UI primitives, shared session context, drawer and toast foundation. **The ten individual pages are not implemented.** Stage 3 and later need explicit approval.

## Files
**Created**
- `frontend/app/(workbench)/workbench.css`: hand-written theme (CSS variables for the reference palette, shell, header, sidebar, drawer, toast, table and primitive classes). Everything is under `.wb-app` or a `wb-` prefix so it cannot affect the existing page at `/`.
- `frontend/app/(workbench)/layout.tsx`: imports the CSS and wraps routes in `AppShell`.
- `frontend/app/(workbench)/[view]/page.tsx`: one preview route (statically generated for the ten ids, 404 otherwise) that renders `ViewPlaceholder`.
- `frontend/components/icons.tsx` (22 inline SVG icons, no library), `components/shell/{nav.ts,Header.tsx,Sidebar.tsx,AppShell.tsx,ResourceDrawer.tsx,Toast.tsx}`, `components/ui/{primitives.tsx,ViewPlaceholder.tsx}`.
- `frontend/state/WorkbenchContext.tsx`: shared provider and `useWorkbench()` hook.

**Modified**
- `frontend/app/layout.tsx`: wraps children in `WorkbenchProvider`; page title and description now use the product name "Cloud Intelligence Workbench" (this also changes the title of the existing page at `/`).
- `frontend/app/page.tsx`: two lines only: imports and calls `useWorkbench()` instead of `useCloudConnection()` (same destructured names, UI and JSX untouched).
- `document/claude.md` (this entry).

**Unchanged** (hash prefixes identical before and after): `package.json`, `package-lock.json`, `tsconfig.json`, `next-env.d.ts`, `Dockerfile`, `.dockerignore`, `app/globals.css`; `state/useCloudConnection.ts` and `lib/*` were not edited in this stage. No backend, Compose or dependency change.

## Shell behaviour
- Ten navigation items in three groups: Core Intelligence (Investigate, Services, Resources, Workload Intelligence, Architecture Explorer), Optimisation & AI (Opportunities, AI Investigation, Migration Architect), Governance & Scans (Reports, Accounts & Scans). Four items carry a **Planned** tag because the backend has no capability behind them: Workload Intelligence, Architecture Explorer, AI Investigation, Migration Architect. Each placeholder states its limitation (facts from the repository only) and shows no data.
- Header: product name, "Read-only" badge (tooltip says the app only issues read-only cloud API calls), "Session only" badge, connection chip, Connect account / Reconnect link (to `/accounts`), disabled search box, "Last analysis" client-side time, and a notices menu fed only by real values (failed connect, failed cost or scan request, scan checks whose status is not `scanned`).
- Sidebar footer: "Scan checks completed X / Y" from the latest `scan_status`, plus "Read-only API calls only". No coverage percentage or IAM claim.
- Drawer and toast are foundations (`openDrawer`, `closeDrawer`, `showToast` in the context); nothing opens them yet.
- Mobile: below 1024 px the sidebar becomes a slide-in menu with a backdrop; it closes on route change. Skip link, `aria-current`, focus rings, Escape handling for the menu and drawer.

## How the shared context preserves the existing connection state
- `WorkbenchProvider` (mounted in the root layout) calls the unchanged `useCloudConnection()` once and spreads everything it returns into the context value. All connection state, form state, `connectAWS`, `connectGCP`, `selectProvider`, provider-tagged results, session-token support and credential clearing therefore still live in that single hook instance; the existing page reads them through `useWorkbench()`.
- Extra values are derived only: the last-analysis snapshot is taken in an effect when `loading` goes from true to false, and counts the attempt as connected only if the hook's message starts with "Connected successfully" and the provider still matches the selected provider; notices are computed from `message`, `costError` and `scan.scan_status`. Nothing is persisted and no credential is read or stored by the context.
- Because the provider is in the root layout, connection state now survives client-side navigation between `/` and the workbench routes (previously there was only one route). A browser refresh still resets everything, as before.

## Verification (executed)
- `npx --no-install tsc --noEmit --incremental false`: exit 0.
- `npm run build` (Next.js 15.5.29): exit 0; 14 static pages (`/`, `/_not-found`, ten `/[view]` paths, plus internal pages); `/` is 5.73 kB (was 5.09 kB) with 109 kB First Load JS.
- `git diff --check`: exit 0.
- Local smoke test with `next start` on a temporary port (stopped afterwards; no Docker): `/` returns 200 with the old wizard ("Get started") and no workbench markup; `/investigate`, `/workloads`, `/accounts` return 200 with the shell, 10 navigation links, 4 Planned tags, one `aria-current` link and "Not connected"; an unknown path returns 404. This checks server-rendered HTML only.

## Deviations from the HTML reference
- Account selector (three demo accounts) replaced by a read-only connection chip and a Connect/Reconnect link; region selector omitted (the backend scans one region and does not report it); DEMO DATA badge replaced by "Session only"; READ-ONLY tooltip reworded to avoid claiming IAM scope facts; notifications menu shows real scan notices instead of demo alerts; header search present but disabled.
- Sidebar footer: "Telemetry Coverage 86%" and "Zero write scopes active" replaced by "Scan checks completed X / Y" and "Read-only API calls only". The Opportunities count appears only after a scan.
- Icons are custom-drawn, not Lucide. Fonts are system fonts, with Inter and JetBrains Mono named first (not loaded). Tailwind utilities were translated to hand-written classes; some pixel values may differ slightly.
- Added accessibility behaviour not in the prototype: skip link, focus-visible rings, ARIA roles and labels, Escape to close menus.
- Muted text (`#6e7681` on `#0b0f14`, about 4.2:1) is used only for decorative or secondary labels, as in the design.

## Still needs browser verification (not testable by the agent)
Visual fidelity against the reference (spacing, colours, typography with system fonts); responsive behaviour at 640, 768, 1024 and 1280 px; mobile menu open/close and backdrop; notices dropdown outside-click and Escape; keyboard navigation and focus rings; the drawer and toast (no trigger exists until pages are built); that old-page behaviour at `/` (connect flows, token field, credential clearing) is unchanged when run against a backend; and that connection state persists when moving from `/` to a workbench route.
