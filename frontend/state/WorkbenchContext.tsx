'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { SCAN_CHECKS_ID } from "../lib/ids";
import { scanAws, scanGcp } from "../lib/scan";
import type { AuthCode, IncompleteChecks, ScanRequest } from "../lib/scan";
import { ALL_REGIONS, filterForSession } from "../lib/regions";
import type { ScanSession } from "../lib/types";

// Shared session for the whole app (decision D-UI-1): the results of every completed scan, kept in
// memory for this browser tab, plus shell-only state (alerts, drawer, toast).
//
// This state holds results only. Credentials never enter it: the connect form keeps them in its own
// local state and passes them to `runScan`, which hands them to lib/scan.ts for the request and
// keeps nothing. Nothing here is persisted (no browser storage, cookies or URLs).

export type Notice = { id: string; title: string; detail: string };

export type DrawerContent = { title: string; subtitle?: string; tag?: string; body: ReactNode };

export type ScanResult =
  | { ok: true; sessionId: string; warnings: string[]; incomplete: IncompleteChecks | null }
  | { ok: false; message: string; code?: AuthCode };

export type WorkbenchValue = {
  // Completed scans of this browser tab, newest first.
  sessions: ScanSession[];
  activeSessionId: string | null;
  activeSession: ScanSession | null;
  setActiveSessionId: (id: string) => void;
  // Removes a scan from this tab's memory only. Nothing is deleted anywhere else.
  removeSession: (id: string) => void;
  // Region filter of the active scan: "all", a region code, "global" or "unknown". Each scan keeps
  // its own selection. It only filters results that are already loaded: no request, no credentials.
  regionFilter: string;
  setRegionFilter: (value: string) => void;
  // "Show problems only" in Scan check details, per scan. null means the user has not chosen: the
  // table then defaults to problems only when there is at least one problem.
  problemsOnlyChoice: boolean | null;
  setProblemsOnly: (value: boolean) => void;
  // Shows every region, turns problems-only on and scrolls to Scan check details.
  reviewProblems: () => void;
  // Decision D-UI-2: connected means at least one completed scan exists in this session.
  connected: boolean;
  // True while a scan request is running.
  scanning: boolean;
  // Runs a scan. On success the session is added, made active and a toast is shown.
  runScan: (request: ScanRequest) => Promise<ScanResult>;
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
  const [sessions, setSessions] = useState<ScanSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [regionFilters, setRegionFilters] = useState<Record<string, string>>({});
  const [problemsOnlyChoices, setProblemsOnlyChoices] = useState<Record<string, boolean>>({});
  const [scanning, setScanning] = useState(false);
  const scanLock = useRef(false);
  const sequence = useRef(0);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((text: string) => {
    setToast(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2800);
  }, []);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  const runScan = useCallback(async (request: ScanRequest): Promise<ScanResult> => {
    // The ref blocks a second submission before React has re-rendered the disabled button.
    if (scanLock.current) return { ok: false, message: "A scan is already running." };
    scanLock.current = true;
    setScanning(true);
    try {
      const outcome = request.provider === "AWS" ? await scanAws(request) : await scanGcp(request);
      if (!outcome.ok) return { ok: false, message: outcome.message, ...(outcome.code ? { code: outcome.code } : {}) };

      sequence.current += 1;
      const session: ScanSession = {
        id: `${request.provider.toLowerCase()}-${Date.now().toString(36)}-${sequence.current}`,
        scannedAt: new Date().toISOString(),
        ...outcome.data,
      };
      setSessions((previous) => [session, ...previous]);
      setActiveSessionId(session.id);
      showToast(`Scan added: ${session.provider} · ${session.accountLabel}`);
      return { ok: true, sessionId: session.id, warnings: outcome.warnings, incomplete: outcome.incomplete };
    } finally {
      scanLock.current = false;
      setScanning(false);
    }
  }, [showToast]);

  const removeSession = useCallback((id: string) => {
    const remaining = sessions.filter((item) => item.id !== id);
    setSessions(remaining);
    setRegionFilters((previous) => {
      const { [id]: _removed, ...rest } = previous;
      return rest;
    });
    setProblemsOnlyChoices((previous) => {
      const { [id]: _removed, ...rest } = previous;
      return rest;
    });
    if (activeSessionId === id) setActiveSessionId(remaining[0]?.id ?? null);
    showToast("Scan removed from this session");
  }, [sessions, activeSessionId, showToast]);

  const activeSession = useMemo(
    () => sessions.find((item) => item.id === activeSessionId) ?? null,
    [sessions, activeSessionId],
  );

  const regionFilter = filterForSession(regionFilters, activeSessionId);
  const setRegionFilter = useCallback((value: string) => {
    if (activeSessionId) setRegionFilters((previous) => ({ ...previous, [activeSessionId]: value }));
  }, [activeSessionId]);

  const problemsOnlyChoice = activeSessionId && activeSessionId in problemsOnlyChoices ? problemsOnlyChoices[activeSessionId] : null;
  const setProblemsOnly = useCallback((value: boolean) => {
    if (activeSessionId) setProblemsOnlyChoices((previous) => ({ ...previous, [activeSessionId]: value }));
  }, [activeSessionId]);

  const reviewProblems = useCallback(() => {
    if (!activeSessionId) return;
    setRegionFilters((previous) => ({ ...previous, [activeSessionId]: ALL_REGIONS }));
    setProblemsOnlyChoices((previous) => ({ ...previous, [activeSessionId]: true }));
    // Wait for the table to re-render, then move the view and keyboard focus to it.
    requestAnimationFrame(() => {
      const target = document.getElementById(SCAN_CHECKS_ID);
      if (!target) return;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
      target.focus({ preventScroll: true });
    });
  }, [activeSessionId]);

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

  const value: WorkbenchValue = {
    sessions, activeSessionId, activeSession, setActiveSessionId, removeSession,
    regionFilter, setRegionFilter,
    problemsOnlyChoice, setProblemsOnly, reviewProblems,
    connected: sessions.length > 0,
    scanning, runScan,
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
