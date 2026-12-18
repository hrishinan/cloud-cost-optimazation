# UI Port Plan: `docs/design/cloud_intelligence_workbench.html` to Next.js (real data)

Status: **PLAN ONLY. No code changed.** Written from a read of the mockup (2,820 lines), the current `frontend/` tree and `backend/app/api/routes.py`.

## 0. Conventions and ground rules

**Sources read.** Mockup: `docs/design/cloud_intelligence_workbench.html` (moved from the repo root; all line numbers in this plan refer to that file). Frontend: `frontend/app/(workbench)/`, `components/`, `lib/`, `state/`, `app/page.tsx`. Backend: `backend/app/api/routes.py`.

**Line numbers.** Plain numbers are exact (from `grep -n` / file reads). A leading `~` means approximate (±10 lines, taken from nearby comment anchors).

**Data status legend** used in every mapping table:

| Status | Meaning |
|---|---|
| **Available** | The backend already returns it today (endpoint + field cited). |
| **Partial** | Some of it exists, or it can be derived client-side from real fields, or it exists with a narrower meaning (for example month-to-date only). |
| **Missing** | No backend data. The UI shows an honest empty state or a "Planned" tag. |

**Rules for the port (from the project owner).**
1. Rebuild every mockup surface as React components. No `dangerouslySetInnerHTML`, no iframe or embed of the HTML file, no CDN scripts (Tailwind, Lucide, Chart.js, fonts) in the shipped app.
2. Match the visual design closely: colours, fonts, spacing, layout, icons, interactions.
3. Real data only from the existing API (`frontend/lib/api.ts`, `backend/app/api/routes.py`). Where no data exists: empty state or "Planned". Never show fabricated numbers as real.
4. Optional **Demo Mode**: off by default, a clear "DEMO DATA" banner, sample data only from `frontend/lib/demo-fixtures.ts`.
5. Never show "Zero write scopes active". Use "Read-only API calls only - credential permissions not verified" until permission verification exists (audit finding: `routes.py:67`, `:271` only authenticate).
6. No new heavy dependencies without approval (listed in section 9).

**The mockup itself contains fabricated content beyond its sample data.** These must not be ported as if real, even in live mode:

| Fabricated in the mockup | Where | Port rule |
|---|---|---|
| Heatmap cells generated from `p50 x weekend factor + jitter` | `renderWorkloads` ~1675-1715 | Heatmap shows real hour x weekday aggregates or nothing |
| Drawer CPU sparkline generated with `Math.sin()` | `openResourceDrawer` ~1600-1625 | Sparkline only from real series |
| Coverage bars (100/100/98/partial/74 %) | `renderInvestigate` 1073-1092 | Derive from `scan_status` or omit |
| "Health summary" tiles (Multi-AZ DBs 16/18, Unattached Vols 7, Idle GPUs) | 1104-1122 | Only unattached volumes is derivable (EBS findings) |
| Rightsizing candidates table with dollar impacts | `renderWorkloads` 1791-1879 | Planned |
| Canned, keyword-matched AI replies | `submitAIQuery` 2320-2367 | Demo Mode only |
| Migration costs hardcoded (`currentAws = 84210`, `likeForLike`, `cloudNativeOpt`) | `renderMigration` ~2386-2392 | Demo Mode only |
| Static notification list, accounts table, scan history, "verified collectors" text | 201-229, 2645-2750 | Replace with real session data (section 3) |
| Report "health" rows with fixed percentages | 2538-2541 | Derive from `scan_status` |
| JSON export metadata `readOnly: true` | 2615 | Drop. Keep `demoData` flag (true in Demo Mode) |
| Currency hardcoded as `$` (`fmtUSD`, 779) | everywhere | Use `money(amount, currency)` from `lib/format.ts` with the API's `currency` |

---

## 1. Design tokens

### 1.1 How the mockup styles things

The mockup uses **Tailwind via the CDN script** (line 14) with a custom config (lines 16-40) plus a small `<style>` block (lines 50-130). Fonts come from Google Fonts (line 11), icons from Lucide (line 44), charts from Chart.js 4.4.1 (line 47). Body: `class="h-screen overflow-hidden flex flex-col select-none"` (133); the main area re-enables selection (279).

### 1.2 Colours

Tailwind config `theme.extend.colors`, lines 24-34 (the names are the mockup's own):

| Token (mockup name) | Value | Used for | Existing `--wb-*` variable in `workbench.css` |
|---|---|---|---|
| `base` | `#0b0f14` | page background, scrollbar track | `--wb-base` (exists) |
| (arbitrary) | `#0e131b` | header, sidebar, table header, drawer head (11 uses) | `--wb-bar` (exists) |
| `panel` | `#11161f` | panels, selects, dropdowns, tooltips | `--wb-panel` (exists) |
| `elevated` | `#161d29` | hover, active nav, toast, brand mark | `--wb-elevated` (exists) |
| `borderline` | `#232c3d` | all borders (14 uses) | `--wb-border` (exists) |
| (arbitrary) | `#1b2332` | row dividers, progress track, chart grid (10 uses) | `--wb-border-soft` (exists) |
| `textpri` | `#e6edf3` | primary text | `--wb-text` (exists) |
| `textsec` | `#8b949e` | secondary text, chart ticks | `--wb-text-sec` (exists) |
| `textmut` | `#6e7681` | muted text, baseline series | `--wb-text-mut` (exists) |
| `accentCyan` | `#22d3ee` | active nav, links, line chart, coverage | `--wb-cyan` (exists) |
| `accentBlue` | `#3b82f6` | service tag, GCP dot, waterfall endpoints | `--wb-blue` (exists) |
| `accentAmber` | `#f59e0b` | AWS dot, warnings, bell pip | `--wb-amber` (exists) |
| `accentGreen` | `#10b981` | read-only badge, savings, scan dot | `--wb-green` (exists) |
| `accentRed` | `#ef4444` | anomalies, cost increases | `--wb-red` (exists) |
| scrollbar hover | `#334155` | scrollbar thumb hover (line ~70) | hard-coded in `workbench.css`; make `--wb-scroll-hover` |
| architecture grid | `#141b26` | SVG grid pattern (~1969) | **new** `--wb-grid` |
| heatmap scale | `#132030 #163a4f #0e627a #22a6c7 #f59e0b #ef4444` | cell colour by `<15 / <30 / <50 / <70 / <85 / else` (`heatColor`, 1691-1698) | **new** `--wb-heat-0..5` |
| alpha fills | `rgba(34,211,238,.08)` chart area (2 uses), `.1` | chart area, badges | derive in CSS |
| overlays | `bg-black/60` | sidebar and drawer backdrops (276, 286) | `.wb-nav-backdrop`, `.wb-drawer-backdrop` exist |

Badge tints use `/10` background and `/30` border of each accent (for example line 151). `workbench.css` already defines `.wb-badge-green|amber|cyan|blue|red` with the same alphas.

**Chart palette** (Chart.js options, lines 875-877 and ~1127-1210): line `#22d3ee` on `rgba(34,211,238,.08)`; baseline `#6e7681` dashed `[4,4]`; waterfall ends `#3b82f6`, increases `#ef4444`, decreases `#10b981`; migration bars `#f59e0b / #3b82f6 / #10b981`; grid `#1b2332`; ticks `#8b949e`; tooltip background `#11161f` with border `#232c3d`; chart font JetBrains Mono 10px.

### 1.3 Typography

| Item | Mockup | Line |
|---|---|---|
| Sans | Inter 400/500/600/700 (700 is loaded but `font-bold` is never used, so 400/500/600 suffice) | 11, 21 |
| Mono | JetBrains Mono 400/500/600 | 11, 22 |
| Sizes (px, with use counts) | 10 (40), 10.5 (27), 11 (69), 11.5 (40), 12 (41), 12.5 (10), 13 (24), 13.5 (1), 14 (4), 15 (4), 16 (10), 18 (7) | whole file |
| Weights | `font-medium` 500 (37), `font-semibold` 600 (69), `font-normal` (1) | whole file |
| Letter spacing | `tracking-tight` (-0.025em, 2 uses), `tracking-wider` (0.05em, 19 uses), table header `0.04em` | 88 |
| Numeric | `tabular-nums` on all money and percentages | 56 |
| Page title | 16px / 600 / tight (line 888); panel title 13px / 600 (963); KPI value 18px mono 600 (~912) | |
| Table | `th`: 11px, 600, uppercase, `#8b949e`, bg `#0e131b`, padding 8px 12px (85-96). `td`: 12.5px, padding 8px 12px, bottom border `#1b2332` (97-107) | |

**Current state:** `workbench.css` declares `--wb-font-sans` / `--wb-font-mono` but **no font files are loaded** (`grep` finds no `next/font` or `<link>`), so users get the system fallbacks. Fix in Phase B with `next/font/google` (built into Next, no new npm dependency). It downloads at build time, so the Docker build needs network access (same as `npm ci`). Weights: Inter 400/500/600, JetBrains Mono 400/500/600.

### 1.4 Spacing, sizes, radius, shadow, z-index, motion

| Token | Mockup value | Line / evidence |
|---|---|---|
| Header height | `h-12` = 48px | 135 (`--wb-header-h: 48px` exists) |
| Sidebar width | `w-56` = 224px | 238 (`--wb-sidebar-w: 224px` exists) |
| Main padding | `p-4 md:p-5` = 16px, 20px at md | 279 |
| Content max width | `max-w-[1600px]`, `space-y-4` (16px) | 281 |
| Grid gap | `gap-4` (12 uses); 12-col grid at `xl` (`xl:grid-cols-12`, 957) | |
| Panel padding | `p-3` (16 uses), `p-3.5` (19), `p-2.5` (15) | |
| Common gaps | `gap-2` (42 uses), `gap-1.5` (16) | |
| Drawer width | `max-w-xl` = 576px, `w-full` below | 287 |
| Dropdown width | `w-80` = 320px | 201 |
| Chart height | `h-64` = 256px (971); architecture canvas `h-[460px]` (1956); opportunities list `max-h-[580px]` (2111); chat panel `h-[580px]` (2229) | |
| Radius | 4px panels/inputs/buttons (`rounded`, 101 uses; `.wb-panel` 79-84); 3px badges; 2px progress and chart bars; `rounded-full` dots | `--wb-radius: 4px` exists; add `--wb-radius-sm: 3px`, `--wb-radius-xs: 2px` |
| Shadow | `shadow-2xl` (dropdown 201, drawer 287, search results 183), `shadow-xl` (toast 304) | `workbench.css` uses `0 20px 40px rgba(0,0,0,.5)` |
| Z-index | 10 sidebar backdrop, 20 sidebar, 30 header, 40 drawer backdrop, 50 drawer/dropdown/toast | add `--wb-z-*` |
| Motion | sidebar `duration-150`, drawer `duration-200`, hover `transition-colors`; heatmap cell 0.1s, architecture node/edge 0.15s | 238, 287, 109-127 |
| Breakpoints | Tailwind defaults: `sm` 640 (2 uses), `md` 768 (10), `lg` 1024 (5), `xl` 1280 (32) | `workbench.css` already has the same four `@media` queries (lines 171-190) |
| Scrollbar | 6px, track `#0b0f14`, thumb `#232c3d` radius 3px | 63-77 (already replicated) |

### 1.5 Mapping onto the current styling approach

- **Current approach:** plain CSS. `app/(workbench)/workbench.css` holds `--wb-*` variables and `wb-*` classes, all scoped under `.wb-app`. The old wizard keeps its own light-theme styles in `app/globals.css` (no Tailwind in the project; `package.json` has only `next`, `react`, `react-dom`).
- **Recommendation: keep plain CSS with variables. Do not add Tailwind.** Reasons: (1) the shell already uses it and the colour and size tokens above are already there, (2) the mockup's Tailwind is a CDN runtime, not a build, so adopting it would mean a new dependency plus PostCSS config for no visual gain, (3) scoping under `.wb-app` keeps the old wizard unaffected until it is retired in Phase C.
- **Conversion rule:** each repeated Tailwind utility cluster in the mockup becomes one named class (for example `.wb-kpi`, `.wb-panel-head`, `.wb-toggle`, `.wb-select`, `.wb-btn`, `.wb-btn-primary`, `.wb-chip`, `.wb-table`). Tokens that are missing from `workbench.css` get added in Phase B: radius-sm/xs, grid, heat 0-5, z-index scale, shadow, font-size scale (`--wb-fs-10 .. --wb-fs-18`), scroll-hover.
- **Existing classes** (from `workbench.css`): `wb-app wb-header* wb-brand* wb-badge* wb-conn* wb-search wb-dropdown* wb-sidebar* wb-nav* wb-main wb-view wb-panel wb-panel-pad wb-table wb-kv wb-notice wb-empty wb-page-head wb-page-title-row wb-progress wb-drawer* wb-toast wb-skip`.
- **Note on globals:** `app/layout.tsx` imports `globals.css` for every route, so the light body background and bare `h1/h2/h3` rules apply globally. `.wb-app` is `position: fixed; inset: 0`, which hides them. When `/` is retired (Phase C), move wizard styles out of `globals.css` and set a dark body background.

### 1.6 Claim strings to reword before porting

| Mockup text | Line | Replacement |
|---|---|---|
| "Zero write scopes active" (sidebar footer) | 270 | "Read-only API calls only - credential permissions not verified" |
| Header badge title "Platform has strictly read-only IAM permissions. No mutating operations exist." | 150 | "This app only issues read-only API calls. It does not check the permissions of the credentials you supply." (the current `Header.tsx:53` tooltip is already accurate) |
| "Strictly Read-Only Collectors Enforced" | 2641 | "Read-only API calls only. Credential permissions are not verified." |
| "VERIFIED COLLECTORS (ACTIVE)" and the `ce:... ec2:Describe* ...` list | ~2735 | "Checks that completed in this session" built from `scan_status` |
| "Read-Only IAM Role + STS Session", "Read-Only Service Account (Viewer)" (auth method) | ~2653, ~2679 | Real method: access key, temporary credentials (token supplied), service-account JSON, or server ADC |
| "Never executes mutating cloud API calls" (AI rules) | 2302 | Keep only if reworded "This app only issues read-only API calls" |
| "Telemetry Coverage 86%" (sidebar) | 259-267 | "Scan checks completed" (already how `Sidebar.tsx` labels it) |
| "Verified via Describe APIs" | ~928 | Remove or "Flagged by current checks" |

---

## 2. Layout shell

The shell already exists (Phase A): `AppShell.tsx`, `Header.tsx`, `Sidebar.tsx`, `ResourceDrawer.tsx`, `Toast.tsx`, `nav.ts`. This section lists what the mockup has and the delta.

| Region | Mockup lines | Contents | Current repo | Delta (Phase B unless noted) |
|---|---|---|---|---|
| Header bar | 134-232 | `h-12`, bg `#0e131b`, bottom border | `Header.tsx` | OK |
| Header left | ~137-157 | mobile menu button (`lg:hidden`, 138); logo mark (cyan-bordered 24px square, `cpu` icon) + "CloudIntel Workbench" (13.5px); badges READ-ONLY (green, 150-151) and DEMO DATA (amber, `flask-conical`, ~153-155) | brand + "Read-only" + "Session only" badges | Rename brand to "CloudIntel Workbench"; reword READ-ONLY title (1.6); **DEMO DATA badge only in Demo Mode**; "Session only" can stay |
| Header centre | ~159-189 | account `<select>` with provider dot (161-168, 3 accounts); region `<select>` ("All Regions" + 3, 170-177, `md+`); global search with results dropdown (179-186, `xl+`) | single "connection" chip + "Reconnect" link; search input disabled | Account switcher over the accounts held in session (one real account today; section 6); region switcher shows the scanned region only (disabled "All regions: Planned"); search enabled over loaded data (Phase D/E) |
| Header right | ~190-231 | "Scan: 12m ago (UTC)" (`lg+`, 191-196); bell with amber pip and dropdown "Telemetry Alerts (Demo)" (198-230, dropdown 201-229) | "Last analysis" client time; bell with real scan notices | Keep real notices; mockup's three alerts are demo-only. Label time "local" |
| Sidebar | 238-273 | `w-56`, three groups with 10px uppercase titles (241-261): Core Intelligence (5 items), Optimisation & AI (3), Governance & Scans (2); active item = `elevated` bg + 2px cyan left border + cyan icon; Opportunities count badge (amber when active) from `renderSidebar` (797-828) | `Sidebar.tsx`, `nav.ts` (same 10 items, "Planned" tags) | Match; count badge uses real findings count (exists) |
| Sidebar footer | 259-272 | "Telemetry Coverage %" + progress bar (cyan) + lock icon line | scan checks completed + bar + "Read-only API calls only" | Wording per 1.6 |
| Backdrop (mobile) | 276 | `bg-black/60`, `lg:hidden` | `.wb-nav-backdrop` | OK |
| Main | 279-281 | scrollable, `p-4 md:p-5`, content `max-w-[1600px]` | `.wb-main` / `.wb-view` | OK; verify the 1600px cap |
| Resource drawer | 285-301 | fixed right, below header, `max-w-xl`, slide `translate-x-full`, head with service tag (blue chip) + name + mono id, close button; backdrop z-40 | `ResourceDrawer.tsx` (title/subtitle/tag/body; Esc, focus return) | Foundation done; content in Phase E |
| Toast | 303-307 | bottom-right, elevated, cyan border, 12px mono, 2.8s timer (`showToast` 782-793) | `Toast.tsx` + `showToast` (2.8s) | OK |

**Interactions in the shell and their React equivalents**

| Mockup function | Lines | Behaviour | React port |
|---|---|---|---|
| `navigateTo(tabId, opts)` | 830-842 | sets active tab, optional `serviceId` / `oppId`, closes mobile nav, re-renders, scrolls main to top | `next/link` + URL: `/services?service=ec2`, `/opportunities?id=...`. Selected IDs live in the URL so back/forward and deep links work |
| `renderSidebar` | 797-828 | builds nav, count badge, coverage, last-scan, provider dot | `Sidebar.tsx` (exists) |
| `toggleNotif` + outside click | 844-851, 2760-2775 | open/close bell dropdown | `Header.tsx` (exists; Esc and outside click handled) |
| Account `change` | ~2752-2760 | resets selected service/opportunity, toast "Switched context to ..." | Phase C (needs multi-account state) |
| Region `change` | ~2761-2764 | re-renders with `regionFilter` | Filter over loaded data only (backend scans one region) |
| Global search `input` | ~2780-2815 | up to 4 resources + 3 services, click opens drawer or service | Client-side search over loaded findings and services (Partial) |
| Mobile menu / backdrop | ~2815-2820 | toggles sidebar | exists (`AppShell.tsx`) |

---

## 3. View inventory

The mockup has exactly **10 views** (`NAV_ITEMS`, 705-716, dispatcher `renderCurrentView` 856-877). Nothing else was found. Cross-cutting pieces (resource drawer, global search, notifications, toast) are covered in section 2 and in the Resources view.

Mockup data is held in `ACCOUNTS` (313-701; three accounts), plus `WORKLOADS` (1641-1672) and `ARCH_NODES`/`ARCH_EDGES` (1884-1906).

Backend response shapes used in the tables below (verified in `routes.py`, `lib/types.ts`):
- **Connect:** AWS `{connected, provider, account_id, arn, region}` (68-74); GCP `{connected, provider, project_id, auth_method, billing_export_configured, note}` (272-279).
- **Costs:** `{period{start,end_exclusive}, total, currency, services[{service,amount,currency}], daily[{date,amount}], source, note}`. AWS `/costs` is month-to-date only (82-84). GCP needs a user-supplied billing export table (286-290).
- **Recommendations:** `{findings[{id,service,title,detail,action,risk,estimated_monthly_saving}], scan_status[{service,status,message?,zones?}], supported_checks[], note}`. `risk` is `low` or `medium` only; `estimated_monthly_saving` is always `null` today.

### 3.1 Investigate (`/investigate`) - mockup 879-1220

- **Elements:** title row with provider/account chip and two buttons ("Review N Findings", "Export Brief") (887-905); six-cell KPI strip (906-955); main chart panel with two-way toggle "30d Daily Trend / MoM Waterfall" (959-975); "Major Cost Drivers" top-6 list (976-1003); anomalies table (1006-1040); "Prioritised Engineering Investigations" top 3 (1042-1064); "Infrastructure Health & Telemetry Coverage" panel with 5 coverage bars, a missing-telemetry notice and a 3-tile health grid (1066-1125).
- **Functions:** `renderInvestigate` (882), `setInvestigateChart(mode)` (1216; sets `investigateChartMode`, re-renders), `renderChart` (760), `navigateTo` (buttons and rows).

| UI element | Data needed | Backend source | Status |
|---|---|---|---|
| Provider / account chip | provider, account id | connect `account_id` (AWS), `project_id` (GCP) | Available |
| MTD expenditure | total + currency | `costs.total`, `costs.currency` (`routes.py:112-116`; GCP `:318-325`) | Available (GCP only with a billing table) |
| Variance % and "Prev" | same period last month | none | Missing (needs a second Cost Explorer query) |
| EOM forecast | forecast | none (no `GetCostForecast`) | Missing |
| Discovered resources / regions | counts | none (only flagged findings) | Missing. Can show "N flagged" derived from `scan.findings` (Partial) |
| Active opportunities | count; est. savings | `scan.findings.length`; savings all `null` | Count Available; savings Missing |
| Cost anomalies | anomalies | none | Missing |
| Telemetry coverage | agent coverage | none; only `scan_status` ratio | Partial (relabel "Scan checks completed") |
| Daily trend line | daily series + baseline | `costs.daily` (`:106-109`) | Partial (month-to-date only; no 30-day window; no baseline) |
| MoM waterfall | per-driver month deltas | none | Missing (hide the toggle option or show "Planned") |
| Major cost drivers (name, MTD, share) | per-service amount | `costs.services[].amount`; share = amount / total (derived) | Partial; delta % Missing |
| Anomalies table | rows | none | Missing |
| Prioritised investigations | top findings | `scan.findings` (title, service, id, risk) | Partial (no savings, no confidence) |
| Coverage bars | per-collector coverage | `scan.scan_status[]` | Partial (status per check, not percentages) |
| Missing-telemetry notice | memory-agent coverage | not collected | Missing. A static disclosure "memory metrics are not collected" is true and allowed |
| Health grid | Multi-AZ DBs, unattached volumes, idle GPUs | EBS findings ("Review unattached EBS volume") | Unattached volumes Partial; other two Missing |

### 3.2 Services (`/services`) - mockup 1221-1383

- **Elements:** header with "Total MTD ... across N services" (1224-1240); left "Service Expenditure Matrix" table (6 columns, row click selects) (1242-1275); right drill-down: 6-month bar chart + MoM badge (1276-1290), "Region-Wise Cost Distribution" bars (1291-1310), "Usage-Type Billing Breakdown" table (1311-1330), "Linked Discovered Resources" list opening the drawer (1331-1360).
- **Functions:** `renderServices` (1224), `selectService(id)` (1379), `openResourceDrawer`, `navigateTo('resources')`, `renderChart('service-trend-chart')`.

| UI element | Data needed | Backend source | Status |
|---|---|---|---|
| Service name, MTD cost | per-service amount | `costs.services[].service`, `.amount` | Available |
| Total MTD, service count | total, length | `costs.total`, `costs.services.length` | Available |
| Prev period, Delta % | previous-month per service | none | Missing |
| Regions, Resources columns | counts | none | Missing (show "-" with a tooltip) |
| Share of bill | amount / total | derived | Available (derived) |
| 6-month trend chart | 6 monthly totals per service | none | Missing (needs monthly CE query; GCP via billing export) |
| Region distribution | cost per region | none | Missing |
| Usage-type table | usage type, quantity, cost | none | Missing |
| Linked resources | findings for the selected service | `scan.findings[]` filtered by service; needs a map from billing names (for example "Amazon Elastic Compute Cloud - Compute", unverified exact strings) to finding names ("EC2") | Partial |

### 3.3 Resources (`/resources`) - mockup 1384-1520

- **Elements:** header "Showing N sampled resources (M total in account)"; filter bar: search, service select, state select, Reset (1426-1442); 9-column dense table with sortable ID, Name, 30d Cost and CPU columns, status badge, row click opens drawer (1443-1500).
- **Functions:** `renderResources` (1387), `sortResources(col)` (1503), `resetResourceFilters` (1513), `openResourceDrawer`. The search input re-renders and refocuses on each keystroke (~1490-1500); in React this is just controlled state.

| UI element | Data needed | Backend source | Status |
|---|---|---|---|
| Resource ID | id | `findings[].id` | Partial (flagged resources only) |
| Name | name tag | EC2 name only inside `detail` text (`routes.py:145,163`) | Partial / Missing as a field |
| Service | service | `findings[].service` ("EC2", "EBS", "EC2 / Elastic IP", "RDS", "Compute Engine") | Available |
| Region | region | request region (AWS) / zone in `detail` text (GCP) | Partial |
| State | state | none (implied by why it was flagged) | Missing |
| Configuration | type, size | free text in `detail` (`:210`, `:351`) | Partial (not structured) |
| 30d Cost | per-resource cost | none | Missing |
| Avg / P95 CPU | utilisation | computed internally in `routes.py:158` but not returned | Missing |
| Assessment badge | status | `findings[].title`, `.risk` | Partial |
| "M total in account" | inventory count | none | Missing |

### 3.4 Resource drawer - mockup 285-301, 1521-1636

- **Elements:** head (service tag, name, id); "30d Attributed Cost" tile; "Region & State"; "Configuration Details" key-values; "Utilisation Telemetry" (avg/P95 CPU, sparkline, memory line or "Unavailable" notice); "Discovered Resource Tags"; "Linked Optimisation Finding" with a button to Opportunities.
- **Functions:** `openResourceDrawer(resId)` (1521), `closeResourceDrawer` (1629).

| UI element | Data needed | Backend source | Status |
|---|---|---|---|
| Service tag, name, id | finding fields | `findings[]` | Available (partial name) |
| Finding title, detail, action, risk | linked finding | `findings[]` | Available |
| Cost, region/state, config | structured resource | none | Missing (config only as `detail` text) |
| Avg / P95 CPU and sparkline | metric series | none returned | Missing |
| Memory | agent metric | not collected | Missing (honest "not collected" text) |
| Tags | tags | `DescribeInstances` returns tags but the route does not pass them on | Missing |

### 3.5 Workload Intelligence (`/workloads`) - mockup 1638-1879 (planned)

- **Elements:** workload selector (3 groups); memory-unavailable alert; P50/P95/P99 24h line chart; peak vs off-peak bar chart plus two stat tiles; 7x24 heatmap with legend and hover titles (1750-1790); rightsizing candidates table (1791-1879).
- **Functions:** `renderWorkloads` (1674), `heatColor` (1691), selector `change` sets `selectedWorkload`.

| UI element | Data needed | Backend source | Status |
|---|---|---|---|
| Workload groups | ASG / tag grouping | none | Missing |
| Percentile series, peak/off-peak, heatmap | hourly CPU percentiles per group | none (only an internal 7-day average per instance, `routes.py:148-158`) | Missing |
| Candidates table | recommended action and impact | none | Missing |

### 3.6 Architecture Explorer (`/architecture`) - mockup 1881-2064 (planned)

- **Elements:** toolbar (cost overlay toggle, layer filter select, zoom +, -, Reset); SVG canvas 920x450 with grid, 8 nodes (160x60), 10 edges in three styles; legend (1946-1962); node inspector with connected relationships (2003-2048).
- **Functions:** `renderArchitecture` (1908), `selectArchNode` (2061), `toggleArchCost` (2062), `zoomArch` (2063, clamps 0.7 to 1.4), `resetArchZoom` (2064). Zoom is a CSS `transform: scale()` on the SVG (1957).

| UI element | Data needed | Backend source | Status |
|---|---|---|---|
| Nodes, edges, edge evidence | resources and relationships | none (no VPC, LB or flow-log collectors) | Missing |
| Cost overlay | per-node cost | none | Missing |

### 3.7 Opportunities (`/opportunities`) - mockup 2066-2205

- **Elements:** risk and confidence filters (2090-2104); master list with category, savings, title, resource, risk/confidence (2105-2127); detail pane: title, tags, "Estimated Monthly Savings" and yearly run-rate, current vs proposed configuration diff, performance/reliability/security impact, evidence block, "Copy Engineering Brief" button (2128-2203).
- **Functions:** `renderOpportunities` (2069), `selectOpp(id)` (2204), filter `change` handlers.

| UI element | Data needed | Backend source | Status |
|---|---|---|---|
| List: title, resource, risk | finding fields | `findings[].title`, `.id`, `.risk` | Available |
| Category | category | derive from `findings[].service` | Partial |
| Confidence | confidence | none | Missing (hide filter or show "Not assessed") |
| Estimated savings (monthly, yearly) | amount | `estimated_monthly_saving`, always `null` | Missing. Show "Not estimated". Never compute it client-side |
| Current configuration | current setup | `findings[].detail` | Partial |
| Proposed configuration | proposed setup | `findings[].action` (advice text, not a diff) | Partial |
| Performance / reliability / security impact | impact text | none | Missing |
| Evidence (window, measurement, source) | structured evidence | none returned (the EC2 rule's 7-day window and 5% threshold exist only in code, `routes.py:152-158`) | Missing |
| Risk filter `High` | risk | backend emits only `low` and `medium` | Offer only values present in the data |
| Copy Engineering Brief | text | built client-side from finding fields | Available (toast must not claim IaC or "demo" text) |

### 3.8 AI Investigation (`/ai`) - mockup 2206-2367 (planned)

- **Elements:** chat feed with user and assistant bubbles (evidence line), prompt chips, input form (2228-2270); right panel: active context (account, MTD, coverage), pinned anomalies, grounding rules (2271-2310).
- **Functions:** `renderAI` (2209), `submitAIQuery(query)` (2320; keyword matching on "nat", "m6i/m7g", "overprovision"; otherwise a generic reply), form `submit`.

| UI element | Data needed | Backend source | Status |
|---|---|---|---|
| Chat answers | AI service | none; no AI code exists in the backend | Missing |
| Context panel (account, MTD) | session values | connect + costs | Available, but meaningless without chat |
| Pinned anomalies | anomalies | none | Missing |

### 3.9 Migration Architect (`/migration`) - mockup 2368-2510 (planned)

- **Elements:** planning-only banner (2396); controls: source chip, target select (GCP or Azure), mode toggle Like-for-Like / Cloud-Native Optimised (2405-2428); cost comparison bar chart plus delta (2429-2441); service mapping table (2442-2465); three risk cards (2466-2509).
- **Functions:** `renderMigration` (2371), `setMigMode(m)` (2509), target `change`.

| UI element | Data needed | Backend source | Status |
|---|---|---|---|
| Everything (costs, mappings, risks) | pricing and mapping engine | none | Missing |

### 3.10 Reports (`/reports`) - mockup 2511-2628

- **Elements:** five selectable report cards (cost, inventory, optimisation, health, historical; `cats` at 2516-2522); "Export CSV" / "Export JSON" buttons; preview table with row count.
- **Functions:** `renderReports` (2514), `selectReport(id)` (2602), `exportReport(fmt)` (2604; builds a `Blob`, `createObjectURL`, anchor click, `showToast`). Pure client side, no server involved.

| Report | Data needed | Backend source | Status |
|---|---|---|---|
| Cost breakdown | service, MTD, prev, delta, share, resources | `costs.services` (+ derived share) | Partial (no prev, delta, resources) |
| Resource inventory | assets, tags, states | `scan.findings` only | Partial (flagged resources only; label it so) |
| Optimisation ledger | findings, savings, confidence | `scan.findings` | Partial (savings and confidence blank) |
| Health and coverage | collectors, status | `scan.scan_status` | Partial (mockup rows are hardcoded) |
| Historical 30d | actual vs baseline | `costs.daily` | Partial (actual month-to-date only; no baseline) |
| CSV / JSON download | rows | client-side `Blob` | Available |

### 3.11 Accounts & Scans (`/accounts`) - mockup 2630-2750

- **Elements:** banner "Strictly Read-Only Collectors Enforced" (2641, reworded per 1.6); "Cloud Account Connections" table with 4 rows including Azure "Planned" (2645-2695); "Recent Scan History" table (2696-2728); "Data Collection Coverage & Missing Permissions" panel (2729-2750). **The mockup has no connect form.** Connection is real here, so the form from the old wizard (`app/page.tsx`) moves into this page in Phase C.
- **Functions:** `renderAccounts` (2633); all static.

| UI element | Data needed | Backend source | Status |
|---|---|---|---|
| Connections table | provider, account/project, auth method, status, last scan, resources, coverage | connect response (account id, `auth_method` for GCP). AWS auth method derived from whether a session token was supplied | Partial (one account per session; resources Missing; coverage = completed/total checks) |
| Azure row | planned | `lib/providers.ts` (`available: false`) | Available (as "Planned") |
| Connect form (new) | credentials | existing `useCloudConnection` | Available (reuse unchanged) |
| Scan history | scan ID, collectors, duration, status | none (no scan records) | Partial: this session's attempts, timed client side |
| Permissions and missing data | per-check outcome | `scan_status[].status` and `.message` (AWS error code) | Partial (outcome per check, not an IAM audit) |
| IAM permission audit | verified policy | none (no permission verification; audit finding 4b) | Missing |

---

## 4. Component list

Existing code in `frontend/` is reused where marked.

| Component | Purpose | Exists | Reuse |
|---|---|---|---|
| `Panel` | bordered panel | `components/ui/primitives.tsx` | Yes (add optional header slot) |
| `Badge`, `PlannedBadge` | tinted tag | primitives.tsx | Yes (add `title`, tone for risk) |
| `PageHeader` | h1 + description + badges | primitives.tsx | Yes (add action slot for buttons) |
| `Notice` | info/alert note | primitives.tsx | Yes |
| `EmptyState` | empty message | primitives.tsx | Yes |
| `Icon` | inline SVG icons (22 glyphs) | `components/icons.tsx` | Yes; add `flask-conical`, `file-down`, `braces`, `compass`, `arrow-right`, `alert-circle` (6 glyphs used by the mockup, none present) |
| `AppShell`, `Header`, `Sidebar` | shell | `components/shell/` | Yes (edits in section 2) |
| `ResourceDrawer` | slide-over | `components/shell/ResourceDrawer.tsx` | Yes (content is passed in) |
| `Toast` | transient message | `components/shell/Toast.tsx` | Yes |
| `ViewPlaceholder`, `nav.ts` | placeholder + nav registry | `components/ui`, `components/shell` | Yes (placeholder stays for Planned views) |
| `WorkbenchContext` | session state | `state/WorkbenchContext.tsx` | Extend (data mode, accounts) |
| `useCloudConnection` | connect + fetch | `state/useCloudConnection.ts` | Reuse unchanged |
| `money()` | currency format | `lib/format.ts` | Yes |
| `StatTile` / `KpiStrip` | metric cell (label, value, delta, sub-line) | no | New |
| `DataTable` | sortable, clickable rows, empty row, sticky header | no (`wb-table` CSS only) | New |
| `FilterBar`, `SelectField`, `SearchField` | filters | no | New |
| `SegmentedToggle` | chart mode, report/mode toggles | no | New |
| `CoverageBar` / `ProgressBar` | labelled percent bar | partial (`wb-progress` CSS) | New component |
| `ServiceCostRow` | name, amount, delta, share bar | no | New |
| `FindingListItem`, `FindingDetail` | opportunity master/detail | no | New |
| `DiffBlock` | current vs proposed | no | New |
| `EvidenceBlock` / `KeyValueList` | key-value rows | `wb-kv` CSS only | New component |
| `SourceTag` | "Measured / Derived / Not collected" label | no | New (supports the honesty rule) |
| `DemoBanner` | "DEMO DATA" banner | no | New |
| `AccountSwitcher`, `RegionSwitcher` | header selects | no | New |
| `ConnectForm` (AWS and GCP), `ProviderPicker` | credentials input | logic in `app/page.tsx` (lines ~15-130) | Extract into components; keep payloads and the "clear secrets in `finally`" behaviour |
| `ConnectionsTable`, `ScanChecksTable`, `PermissionsNotice` | Accounts view | no | New |
| `ExportButtons` + `toCsv()` / `downloadBlob()` | CSV and JSON | no | New helpers (`lib/export.ts`) |
| Chart components | see section 5 | no | New |
| `TopologyGraph` | SVG architecture | no | Planned view only |
| `GlobalSearch` | header search + results | disabled input only | New |

**Data layer.** Add view-model types in `lib/types.ts`, adapter functions `lib/view-models.ts` (backend response to view model: `costs.services` to `ServiceRow[]`, `findings` to `Opportunity[]`, `scan_status` to `CheckRow[]`), and `lib/demo-fixtures.ts` that returns the same view-model types. Views consume view models only, so live and demo data use the same components.

---

## 5. Charts

**What the mockup uses.** Chart.js 4.4.1 from CDN (line 47) with a small registry (`renderChart` 760, `destroyAllCharts` 771) and shared dark defaults (875-877). Six canvas charts, all re-created on every render:

| Chart | Canvas id | Type | Where | Real data possible now |
|---|---|---|---|---|
| Spend trend (area line + dashed baseline) / MoM waterfall | `investigate-main-chart` | line / bar | 959-975, drawn ~1127-1215 | Daily line: yes (month-to-date). Baseline and waterfall: no |
| Service 6-month trend | `service-trend-chart` | bar | ~1285 | No |
| Drawer CPU sparkline (14 pts) | `drawer-sparkline` | line | ~1560 | No |
| CPU percentiles (P50/P95/P99) | `wl-percentile-chart` | line | ~1722 | No (Planned) |
| Peak vs off-peak | `wl-peak-chart` | bar | ~1735 | No (Planned) |
| Migration cost comparison | `mig-cost-chart` | bar | 2429-2441 | No (Planned) |

Not Chart.js: the heatmap is a CSS grid of `div` cells (`.hm-cell`, 1750-1790); the architecture view is hand-written inline SVG (1944-2002); coverage, share and region bars are `div` widths.

**Recommendation: small in-repo SVG chart components, no chart library.**
- Only one chart type is needed with real data in Phase D (daily spend as bars or a line) plus share bars (CSS). The rest are Planned or demo-only.
- Components: `LineChart` (area + optional dashed series, axes, hover tooltip), `BarChart` (including per-bar colour for the waterfall), `Sparkline`, `Heatmap` (CSS grid), `ShareBar`. About 300-400 lines in total, using the tokens in 1.2, with `role="img"` and an `aria-label`, and a visually hidden data table for screen readers.
- Trade-off: custom SVG costs more up-front than `chart.js` + `react-chartjs-2` (about 70 KB gzipped for Chart.js plus a thin wrapper; size is approximate and unverified), but adds no dependency, no canvas lifecycle code (the mockup destroys and recreates charts each render), and matches the existing policy of a dependency-free frontend. If the Planned views ship with live data later and need many chart types, revisit and adopt Chart.js then (approval item, section 9).

---

## 6. Gaps needing backend work

UI features that **cannot be real** without new endpoints or fields. Source names are proposals, not validated against permissions or API cost.

| # | Feature (UI) | What is missing today | Proposed source (AWS / GCP) | Size |
|---|---|---|---|---|
| G1 | Multi-account list and switcher | Backend is stateless; the browser keeps results of one connection and clears secrets. Re-scanning needs the credentials again | Product decision first (section 8, Q1). Without storing credentials, the switcher can only switch between cached results | decision |
| G2 | Region switcher / multi-region scan | One region per request (`routes.py:131`) | Add `regions[]` or "all enabled regions" (`ec2:DescribeRegions`); GCP aggregated list already spans zones | M |
| G3 | Cost history: previous month, MoM delta, 6-month trend, 30-day window | Cost endpoints are month-to-date only (`:82-84`, GCP `:303-304`) | CE `GetCostAndUsage` over a longer range; BigQuery with a wider date filter | M |
| G4 | EOM forecast | none | CE `GetCostForecast`; GCP: deterministic projection (needs a documented method) | S |
| G5 | Cost by region and by usage type (Services drill-down) | CE grouped only by SERVICE (`:91`) | CE `GroupBy` REGION / USAGE_TYPE + `UsageQuantity`; BigQuery `location.region`, `sku.description`, `usage.amount` | M |
| G6 | Cost anomalies | none | CE Anomaly Detection (`GetAnomalies`) or a deterministic baseline over the daily series | M |
| G7 | Full resource inventory (counts, state, config, tags, region) | Only flagged resources, free-text `detail` | AWS Resource Explorer / per-service Describe; GCP Cloud Asset Inventory. New permissions to document | L |
| G8 | Per-resource cost | none | CE with resource-level data is limited and billed separately; or CUR / billing export joins | L |
| G9 | Utilisation: avg, P95, percentiles, hour x weekday heatmap, sparkline | CPU average is evaluated inside the scan and not returned (`:148-158`) | CloudWatch `GetMetricData`; GCP Cloud Monitoring | L |
| G10 | Telemetry coverage (memory/agent detection) | not collected | CloudWatch `CWAgent` metrics presence; GCP Ops Agent metrics | M |
| G11 | Savings estimates, confidence, structured evidence, current/proposed config | `estimated_monthly_saving` always `null`; no confidence or evidence fields | Pricing API, CE rightsizing recommendations, Compute Optimizer; GCP Recommender. Extend the finding schema (`category`, `confidence`, `evidence{window, metric, source}`) | L |
| G12 | Credential permission verification (honest read-only badge) | none (`routes.py:67`, `:271` authenticate only) | IAM policy simulation or attached-policy inspection; GCP `testIamPermissions` | M |
| G13 | Scan history (IDs, durations, status over time) | no scan records, no persistence | Needs a persistence decision (Postgres is unused today) | M |
| G14 | Topology and dependencies | none | Describe APIs, load balancers, flow logs | L |
| G15 | AI Investigation | no AI service | Needs provider/privacy decision (Q4) | L |
| G16 | Migration Architect | no pricing or mapping engine; Azure not supported | Pricing comparison service | L |
| G17 | Top-of-list findings for GCP beyond a VM list | one generic finding per running VM (`:346-356`), no utilisation | Cloud Monitoring + Recommender | M |

---

## 7. Phased implementation order

Sizes: S = under a day, M = 1-3 days, L = 3+ days of work (rough guide). Every phase ends with `npm run build` green and no change to credential handling (secrets cleared in `finally`, never stored, never logged).

### Phase B: shell + design tokens (**M**)

- **Create/change:** `app/layout.tsx` (fonts via `next/font/google`), `app/(workbench)/workbench.css` (new tokens from 1.2 to 1.4; named component classes), `components/icons.tsx` (+6 glyphs), `components/shell/Header.tsx` and `Sidebar.tsx` (brand, badge wording, account/region switcher shells, Demo badge), `components/ui/` (`StatTile`, `DataTable`, `FilterBar`, `SegmentedToggle`, `CoverageBar`, `KeyValueList`, `SourceTag`, `DemoBanner`), `lib/types.ts` (view models), `lib/view-models.ts`, `lib/demo-fixtures.ts` (types and one account; filled per phase), `state/WorkbenchContext.tsx` (`dataMode: 'live' | 'demo'`, default `live`).
- **Acceptance:**
  1. Header, sidebar, drawer and toast match the mockup side by side at 1440 px and 390 px wide (manual screenshot comparison; no automated visual tool is installed).
  2. Inter and JetBrains Mono load (checked in the browser network panel); no external scripts.
  3. No "Zero write scopes active" anywhere (`grep`); badge wording matches 1.6.
  4. `grep -r dangerouslySetInnerHTML frontend/` has no hits; no `<iframe>`; no import of the mockup HTML.
  5. Demo Mode off by default; turning it on shows the DEMO DATA badge and banner.
  6. Keyboard: Tab order, Esc closes drawer and dropdown, visible focus. `npm run build` passes; backend `pytest` unchanged (27 passing).

### Phase C: Accounts & Scans, and the `/` redirect (**L**)

- **Create/change:** `app/(workbench)/accounts/page.tsx`; `components/accounts/ProviderPicker.tsx`, `ConnectForm.tsx` (AWS and GCP, extracted from `app/page.tsx`), `ConnectionsTable.tsx`, `ScanChecksTable.tsx`, `PermissionsNotice.tsx`; `app/page.tsx` becomes a client redirect; `app/globals.css` (move wizard styles out; dark body); `state/WorkbenchContext.tsx` (connection registry skeleton, connect timestamps).
- **Redirect rule:** `/` navigates to `/accounts` when no account is connected, otherwise to `/investigate`. The connection state is in memory (`useCloudConnection`), so after a page refresh it is empty and `/` always lands on `/accounts`. Implement with a client component (`useRouter().replace`) because the server cannot know the state. Show a neutral loading state while redirecting. Deep links to other views stay reachable and render an empty state "Connect an account" (no forced redirect).
- **Acceptance:**
  1. AWS (key, secret, optional session token, region) and GCP (project, billing table, SA JSON) connect through the new form with request payloads identical to today's (`useCloudConnection.ts`, unchanged).
  2. Secret fields are `type="password"` (or equivalent), `autocomplete` off, cleared after every attempt (success or failure); nothing in `localStorage`, `sessionStorage` or cookies (`grep`).
  3. Connections table shows only real values; Azure appears as "Planned"; no scan IDs or durations are invented (this session's attempt, timed client side).
  4. Scan checks table lists each `scan_status` entry with its real status and message; no "verified collectors" or IAM claims.
  5. Redirect behaviour verified for both states; old wizard screens removed; build passes.
  6. Optional Demo Mode toggle loads fixtures with the banner and never calls the backend.

### Phase D1: Investigate (**L**)

- **Create/change:** `app/(workbench)/investigate/page.tsx`; `components/investigate/` (`KpiStrip`, `SpendChart`, `CostDrivers`, `TopFindings`, `CheckStatusPanel`); `components/charts/` (`LineChart`, `BarChart`, `ShareBar`); `lib/view-models.ts`; `lib/demo-fixtures.ts` (Investigate data).
- **Acceptance:** MTD, daily series and service list equal the API response (spot-check against a mocked response). KPIs with no data (variance, forecast, anomalies, resources) show "Not available" with a `SourceTag`, not zeros. The waterfall toggle is absent or marked Planned. Layout matches the mockup at 1440 and 390 px. Empty state when not connected. GCP without a billing table shows the backend's error text, not a blank chart. Currency comes from the response.

### Phase D2: Services (**M**)

- **Create/change:** `app/(workbench)/services/page.tsx`; `components/services/` (`ServiceTable`, `ServiceDetail`); `lib/service-map.ts` (billing name to finding service name); selected service in the URL (`?service=`).
- **Acceptance:** table rows equal `costs.services`; share is derived; prev/delta/regions/resources columns show "-" with an explanatory tooltip; drill-down shows only real parts (share, MTD, linked flagged resources) and "Planned" panels for trend, region and usage-type; selecting a row updates the URL; deep link opens the right service.

### Phase D3: Opportunities (**M**)

- **Create/change:** `app/(workbench)/opportunities/page.tsx`; `components/opportunities/` (`FindingList`, `FindingDetail`, `DiffBlock`, `EvidenceBlock`); `lib/export.ts` (brief text); selected finding in the URL (`?id=`).
- **Acceptance:** list equals `scan.findings`; filters offer only risk values present; savings show "Not estimated" (never a computed number); confidence, impact and evidence sections show "Not provided by the backend" until G11; "Copy Engineering Brief" copies text built from real fields; sidebar count equals list length.

### Phase D4: Resources (**M**)

- **Create/change:** `app/(workbench)/resources/page.tsx`; `components/resources/` (`ResourceTable`, `ResourceFilters`); filter and sort state in the URL or local state.
- **Acceptance:** the page is titled and labelled as "Resources flagged by current checks" (no claim of a full inventory); columns without data show "-"; search, service filter, state filter (only if states exist), sorting work; row click opens the drawer (Phase E; until then the row is non-interactive); "total in account" is not shown.

### Phase E: resource drawer + Reports export (**M**)

- **Create/change:** `components/resources/ResourceDetail.tsx` (drawer body), `app/(workbench)/reports/page.tsx`, `components/reports/` (`ReportCards`, `ReportPreview`), `lib/export.ts` (`toCsv`, `downloadBlob`), `components/shell/GlobalSearch.tsx`, header wiring.
- **Acceptance:** drawer shows real finding fields; CPU, tags, cost and memory areas show "Not collected" / "Not available"; no synthetic sparkline. Five reports preview real data and are labelled with what they cover (for example "flagged resources only"). CSV escapes quotes (as the mockup does, `2610`); JSON metadata has `exportedAt`, `provider`, `accountId`, `demoData`, and no `readOnly` claim; credentials never appear in exports (test with dummy values). Filenames end with `-demo` in Demo Mode. Global search finds loaded services and findings; no results message is accurate.

### Phase F (optional): Planned views and Demo Mode content (**M**)

- **Create/change:** `components/planned/` pages for Workload Intelligence, Architecture Explorer, AI Investigation, Migration Architect (the Planned panel with a limitation text, as `ViewPlaceholder` does today); in Demo Mode only, render the mockup visuals from fixtures with a persistent banner. Chart.js decision (section 9) if the demo views need it.
- **Acceptance:** in live mode these four views show only the Planned explanation; in Demo Mode they show fixture data under a "DEMO DATA" banner; no fixture value can appear in live mode (import boundary: only `DemoDataProvider` imports `demo-fixtures.ts`).

### Replace `[view]` placeholder routes

`app/(workbench)/[view]/page.tsx` keeps serving unbuilt views. Each finished phase adds an explicit route folder (Next prefers the static folder over the dynamic segment). Remove `[view]` and `generateStaticParams` once the last view is built or moved to Phase F.

---

## 8. Open questions for the architects

1. **Accounts model (G1).** Is the workbench single-connection-per-tab (credentials never stored) or multi-account with saved connections? Saved connections need encrypted credential storage or a different auth method (AssumeRole / impersonation), plus login.
2. **Region switcher.** Should "All Regions" trigger a multi-region scan (new backend work, G2) or only filter loaded data?
3. **What counts as connected?** Is `connect` success enough, or must the cost and scan calls also succeed (for example a GCP connect with no billing table)? This decides the `/` redirect target.
4. **Demo Mode.** Should it exist in production builds, or only behind a build flag (`NEXT_PUBLIC_DEMO_MODE`) or a toggle on Accounts? Must demo fixtures be excluded from production bundles?
5. **Badge wording and permission verification (G12).** Is the interim wording in 1.6 acceptable, and is permission verification required before any "read-only" claim beyond "API calls only"?
6. **Savings numbers (G11).** Do we show only estimates backed by Pricing API or recommender sources, or stay at "Not estimated" until that exists? Which services come first?
7. **Visual scope for Planned views.** Should Workload, Architecture, AI and Migration ship only as Planned pages in the first release, or also with Demo Mode visuals (Phase F)?
8. **Retiring the landing page.** The old hero (`app/page.tsx` step 0) is dropped by the `/` redirect. Is that intended, or should a public intro stay?
9. **Frontend testing.** There is no test runner and no lint script. Approve a dev-only runner (for example Vitest + Testing Library) for pure functions (adapters, CSV export, redirect logic), and ESLint with the Next config? Neither is installed today.
10. **Design fidelity checks.** Is manual side-by-side screenshot review enough, or should a visual-regression tool (new dev dependency) be added?
11. **Currency.** AWS returns USD and the GCP currency comes from the export. Should the UI ever convert, or always show the source currency?
12. **Line endings.** Many working-tree files are CRLF while HEAD is LF. Normalise with `.gitattributes` before the port so the frontend diff is readable?

---

## 9. Dependencies for approval

**None are required for Phases B to E as planned.**

| Item | Needed for | Recommendation |
|---|---|---|
| Fonts via `next/font/google` | Inter, JetBrains Mono | Use it (part of `next`, no new package). Needs network at build time |
| Icons | 6 missing glyphs | Extend the existing inline icon set. Alternative `lucide-react` (what the mockup uses; tree-shakable): only if fidelity of all icons must be exact |
| Charts | Phase D and later | In-repo SVG components. Alternative `chart.js@4` + `react-chartjs-2` (matches the mockup's library) if many chart types become real |
| Tailwind | none | Do not add (section 1.5) |
| Test runner / ESLint | acceptance checks | Vitest + Testing Library and ESLint are dev-only and need approval (Q9) |
| Visual regression (Playwright, etc.) | design fidelity | Not recommended now (Q10) |
