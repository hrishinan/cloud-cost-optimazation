import type { IconName } from "../icons";

export type NavGroup = "core" | "opt" | "gov";

export type NavItem = {
  id: string;
  label: string;
  href: string;
  icon: IconName;
  group: NavGroup;
  // True when the backend has no capability behind this section yet (shown as "Planned").
  planned: boolean;
  summary: string;
  // What is missing today. Only facts verified in the repository are stated here.
  limitation: string;
};

export const NAV_GROUPS: { id: NavGroup; label: string }[] = [
  { id: "core", label: "Core Intelligence" },
  { id: "opt", label: "Optimisation & AI" },
  { id: "gov", label: "Governance & Scans" },
];

const BUILT_LATER =
  "The shell is in place; this page is built in a later stage from the data the backend already returns. Nothing is shown here yet.";

export const NAV_ITEMS: NavItem[] = [
  {
    id: "investigate", label: "Investigate", href: "/investigate", icon: "activity", group: "core", planned: false,
    summary: "Month-to-date spend, daily trend, services by cost and the top findings for the connected account.",
    limitation: BUILT_LATER,
  },
  {
    id: "services", label: "Services", href: "/services", icon: "layers", group: "core", planned: false,
    summary: "Service-level cost breakdown from the billing data the backend returns.",
    limitation: BUILT_LATER,
  },
  {
    id: "resources", label: "Resources", href: "/resources", icon: "server", group: "core", planned: false,
    summary: "Resources flagged by the current checks. The backend does not return a full inventory.",
    limitation: BUILT_LATER,
  },
  {
    id: "workloads", label: "Workload Intelligence", href: "/workloads", icon: "bar-chart", group: "core", planned: true,
    summary: "Utilisation percentiles, peak and off-peak behaviour and hour-by-weekday heatmaps.",
    limitation:
      "The backend does not return metric time series. It only evaluates a 7-day EC2 CPU average internally and reports a finding. Percentiles, heatmaps and memory, network or disk data need new collectors.",
  },
  {
    id: "architecture", label: "Architecture Explorer", href: "/architecture", icon: "network", group: "core", planned: true,
    summary: "Dependency and topology view of the connected infrastructure.",
    limitation:
      "The backend collects no relationships (VPCs, subnets, load balancers, database links). A topology view needs new discovery collectors.",
  },
  {
    id: "opportunities", label: "Opportunities", href: "/opportunities", icon: "zap", group: "opt", planned: false,
    summary: "Findings with risk, detail and suggested action. Savings are not calculated by the backend yet.",
    limitation: BUILT_LATER,
  },
  {
    id: "ai", label: "AI Investigation", href: "/ai", icon: "terminal", group: "opt", planned: true,
    summary: "An evidence-grounded assistant for investigating cost and architecture questions.",
    limitation:
      "No AI service exists in the backend, so no AI answers are shown. This section stays a placeholder until an evidence-based advisor is built.",
  },
  {
    id: "migration", label: "Migration Architect", href: "/migration", icon: "git-compare", group: "opt", planned: true,
    summary: "Planning-only comparison of a source account against a target cloud provider.",
    limitation:
      "No migration analysis exists in the backend, and only AWS and GCP connections are implemented (Azure is unavailable). Planning only: it would never change cloud resources.",
  },
  {
    id: "reports", label: "Reports", href: "/reports", icon: "file-spreadsheet", group: "gov", planned: false,
    summary: "CSV and JSON exports of the data from the current session.",
    limitation: BUILT_LATER,
  },
  {
    id: "accounts", label: "Accounts & Scans", href: "/accounts", icon: "shield-alert", group: "gov", planned: false,
    summary: "Connect an account and review the scan checks that completed or failed in this session.",
    limitation: BUILT_LATER,
  },
];

// Views that have their own route folder under app/(workbench)/. The shared [view] placeholder
// route must not serve them. Add an id here when its page is built.
export const BUILT_VIEWS: ReadonlySet<string> = new Set(["accounts"]);

export function findNavItem(id: string): NavItem | undefined {
  return NAV_ITEMS.find((item) => item.id === id);
}
