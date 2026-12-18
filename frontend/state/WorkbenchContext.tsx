'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Provider } from "../lib/types";
import { useCloudConnection } from "./useCloudConnection";

// Shared session for the whole app. It wraps the existing useCloudConnection hook without changing it:
// every value and function the hook returns is passed through unchanged. On top of that it adds
// shell-only state (last analysis snapshot, scan notices, drawer, toast) that is derived from the
// hook's outputs or is purely visual. Nothing here is persisted and no credential is stored.

export type Notice = { id: string; severity: "error" | "warn"; title: string; detail: string };

export type DrawerContent = { title: string; subtitle?: string; tag?: string; body: ReactNode };

type AnalysisSnapshot = { provider: Provider | null; identity: string; ok: boolean; at: Date };

type ConnectionApi = ReturnType<typeof useCloudConnection>;

export type WorkbenchValue = ConnectionApi & {
  // Set when an analysis attempt finishes (client-side time; not a backend scan time).
  lastAnalysis: AnalysisSnapshot | null;
  // True only while the current results belong to the selected provider and the connect step succeeded.
  connected: boolean;
  connectedLabel: string;
  notices: Notice[];
  drawer: DrawerContent | null;
  openDrawer: (content: DrawerContent) => void;
  closeDrawer: () => void;
  toast: string | null;
  showToast: (message: string) => void;
};

const WorkbenchContext = createContext<WorkbenchValue | null>(null);

const CONNECT_OK_PREFIX = "Connected successfully";

export function WorkbenchProvider({ children }: { children: ReactNode }) {
  const connection = useCloudConnection();
  const { provider, loading, message, accountId, gcpProjectId, scan, costError } = connection;

  // Snapshot taken when an analysis attempt finishes (loading goes true -> false).
  const [lastAnalysis, setLastAnalysis] = useState<AnalysisSnapshot | null>(null);
  const wasLoading = useRef(false);
  useEffect(() => {
    if (wasLoading.current && !loading) {
      const ok = message.startsWith(CONNECT_OK_PREFIX);
      const identity = provider === "AWS" ? accountId : provider === "GCP" ? gcpProjectId.trim() : "";
      setLastAnalysis({ provider, identity, ok, at: new Date() });
    }
    wasLoading.current = loading;
  }, [loading, message, provider, accountId, gcpProjectId]);

  const connected = Boolean(lastAnalysis && lastAnalysis.ok && lastAnalysis.provider === provider && provider !== null);
  const connectedLabel = connected && lastAnalysis
    ? `${lastAnalysis.provider} · ${lastAnalysis.identity || "connected"}`
    : "Not connected";

  // Notices are built only from values the existing hook already exposes.
  const notices = useMemo<Notice[]>(() => {
    const list: Notice[] = [];
    if (message && !message.startsWith(CONNECT_OK_PREFIX)) {
      list.push({ id: "connect", severity: "error", title: "Connection failed", detail: message });
    }
    if (costError) {
      list.push({ id: "costs", severity: "error", title: "Cost or scan request failed", detail: costError });
    }
    for (const item of scan?.scan_status ?? []) {
      if (item.status !== "scanned") {
        list.push({
          id: `scan-${item.service}`,
          severity: "warn",
          title: `${item.service}: ${item.status.replaceAll("_", " ")}`,
          detail: item.message ?? "",
        });
      }
    }
    return list;
  }, [message, costError, scan]);

  const [drawer, setDrawer] = useState<DrawerContent | null>(null);
  const openDrawer = useCallback((content: DrawerContent) => setDrawer(content), []);
  const closeDrawer = useCallback(() => setDrawer(null), []);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((text: string) => {
    setToast(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2800);
  }, []);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  const value: WorkbenchValue = {
    ...connection,
    lastAnalysis, connected, connectedLabel, notices,
    drawer, openDrawer, closeDrawer, toast, showToast,
  };
  return <WorkbenchContext.Provider value={value}>{children}</WorkbenchContext.Provider>;
}

export function useWorkbench(): WorkbenchValue {
  const value = useContext(WorkbenchContext);
  if (!value) throw new Error("useWorkbench must be used inside WorkbenchProvider");
  return value;
}
