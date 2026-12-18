'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { ScanSession, ScanStatusEntry } from "../lib/types";
import { useCloudConnection } from "./useCloudConnection";

// Shared session for the whole app. It wraps the existing useCloudConnection hook without changing it:
// every value and function the hook returns is passed through unchanged. On top of that it keeps
// the results of every completed scan in memory (decision D-UI-1) plus shell-only state (alerts,
// drawer, toast).
//
// Nothing here is persisted: no localStorage, sessionStorage or cookies. A ScanSession holds scan
// results only. Credentials stay in the hook's form state, which clears them after every attempt.

export type Notice = { id: string; title: string; detail: string };

export type DrawerContent = { title: string; subtitle?: string; tag?: string; body: ReactNode };

type ConnectionApi = ReturnType<typeof useCloudConnection>;

export type WorkbenchValue = ConnectionApi & {
  // Completed scans of this browser tab, newest first.
  sessions: ScanSession[];
  activeSessionId: string | null;
  activeSession: ScanSession | null;
  setActiveSessionId: (id: string) => void;
  // Decision D-UI-2: connected means at least one completed scan exists in this session.
  connected: boolean;
  // Failed or incomplete checks of the active scan.
  notices: Notice[];
  drawer: DrawerContent | null;
  openDrawer: (content: DrawerContent) => void;
  closeDrawer: () => void;
  toast: string | null;
  showToast: (message: string) => void;
};

const WorkbenchContext = createContext<WorkbenchValue | null>(null);

export function WorkbenchProvider({ children }: { children: ReactNode }) {
  const connection = useCloudConnection();
  const { provider, loading, accountId, region, gcpProjectId, costs, scan } = connection;

  const [sessions, setSessions] = useState<ScanSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const wasLoading = useRef(false);
  const sequence = useRef(0);

  // When an analysis attempt finishes (loading goes true -> false) and the backend returned costs
  // or a scan, record it as a session. Costs and scan are only set after the connect call
  // succeeded, so a failed connection never creates a session.
  useEffect(() => {
    const finished = wasLoading.current && !loading;
    wasLoading.current = loading;
    if (!finished || !provider || (!costs && !scan)) return;

    const identity = provider === "AWS" ? accountId : gcpProjectId.trim();
    const scanStatus: ScanStatusEntry[] = [...(scan?.scan_status ?? [])];
    // A request that failed outright is an incomplete check. The text is ours, not the backend's.
    if (!scan) scanStatus.push({ service: "Resource scan", status: "request_failed" });
    if (!costs) scanStatus.push({ service: "Cost data", status: "request_failed" });

    sequence.current += 1;
    const session: ScanSession = {
      id: `${provider.toLowerCase()}-${Date.now().toString(36)}-${sequence.current}`,
      provider,
      accountLabel: identity || "unknown",
      accountId: identity,
      region: provider === "AWS" ? region.trim() : null,
      scannedAt: new Date().toISOString(),
      costs: costs ?? null,
      findings: scan?.findings ?? [],
      scanStatus,
    };
    setSessions((previous) => [session, ...previous]);
    setActiveSessionId(session.id);
  }, [loading, provider, accountId, region, gcpProjectId, costs, scan]);

  const activeSession = useMemo(
    () => sessions.find((item) => item.id === activeSessionId) ?? null,
    [sessions, activeSessionId],
  );

  // Alerts come only from the active scan's failed or incomplete checks.
  const notices = useMemo<Notice[]>(() => {
    if (!activeSession) return [];
    return activeSession.scanStatus
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => item.status !== "scanned")
      .map(({ item, index }) => ({
        id: `${activeSession.id}-${index}`,
        title: `${item.service}: ${item.status.replaceAll("_", " ")}`,
        detail: item.message ?? "",
      }));
  }, [activeSession]);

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
    sessions, activeSessionId, activeSession, setActiveSessionId,
    connected: sessions.length > 0,
    notices,
    drawer, openDrawer, closeDrawer, toast, showToast,
  };
  return <WorkbenchContext.Provider value={value}>{children}</WorkbenchContext.Provider>;
}

export function useWorkbench(): WorkbenchValue {
  const value = useContext(WorkbenchContext);
  if (!value) throw new Error("useWorkbench must be used inside WorkbenchProvider");
  return value;
}
