'use client';

import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { COMMON_REGIONS } from "../../lib/regions";
import type { AuthCode, IncompleteChecks } from "../../lib/scan";
import { useWorkbench } from "../../state/WorkbenchContext";
import { AWS_COST_NOTE, CredentialNotice, FormStatus, GUIDANCE, ScanButton } from "./ScanFormParts";

// Which field a credential error is about. "expired" refers to the temporary credentials' token.
function fieldForCode(code: AuthCode | undefined): "key" | "secret" | "token" | null {
  if (code === "invalid_key") return "key";
  if (code === "bad_secret") return "secret";
  if (code === "expired") return "token";
  return null;
}

// Credentials live only in this component's state. The secret access key and the session token are
// cleared in `finally` after every attempt: success, failure or timeout. They are passed to
// `runScan` and are never put in context, a ScanSession, a URL, a log or browser storage.
export function AwsForm() {
  const { scanning, runScan } = useWorkbench();
  const keyId = useId();
  const secretId = useId();
  const tokenId = useId();
  const tokenHintId = useId();
  const tokenErrorId = useId();
  const errorId = useId();
  const keyRef = useRef<HTMLInputElement>(null);
  const secretRef = useRef<HTMLInputElement>(null);
  const tokenRef = useRef<HTMLInputElement>(null);

  const [accessKeyId, setAccessKeyId] = useState("");
  const [secretAccessKey, setSecretAccessKey] = useState("");
  const [sessionToken, setSessionToken] = useState("");
  const [regionMode, setRegionMode] = useState<"all" | "specific">("all");
  const [selectedRegions, setSelectedRegions] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  // False after an attempt has cleared the token. The ASIA warning stays hidden until the user edits
  // the access key ID or the token again, because the auth error is the message that matters then.
  const [warningArmed, setWarningArmed] = useState(true);
  // The field a credential error is about (from the backend's `code`), so it can be marked and focused.
  const [errorField, setErrorField] = useState<"key" | "secret" | "token" | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  const [incomplete, setIncomplete] = useState<IncompleteChecks | null>(null);
  const submitting = useRef(false);

  // Temporary credentials (access key IDs starting with ASIA) are rejected by AWS without the
  // matching session token. Long-term keys (AKIA...) do not need one. The key ID itself is only
  // ever shown in its own input; the messages below never repeat it.
  const needsToken = accessKeyId.trim().startsWith("ASIA") && !sessionToken.trim();
  const showTokenWarning = needsToken && warningArmed;

  // Focus the field a credential error is about, once the form is enabled again after the scan.
  useEffect(() => {
    if (focusRequest === 0) return;
    const target = errorField === "key" ? keyRef : errorField === "secret" ? secretRef : errorField === "token" ? tokenRef : null;
    target?.current?.focus();
  }, [focusRequest, errorField]);

  function toggleRegion(code: string) {
    setSelectedRegions((current) => (current.includes(code) ? current.filter((item) => item !== code) : [...current, code]));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || scanning) return;
    if (needsToken) {
      // Submitting without the token is blocked, and the reason is shown again.
      setWarningArmed(true);
      tokenRef.current?.focus();
      return;
    }
    submitting.current = true;
    setError("");
    setErrorField(null);
    setWarnings([]);
    setIncomplete(null);
    setDone(false);
    try {
      const regions = regionMode === "all" ? "all" : selectedRegions;
      const result = await runScan({ provider: "AWS", accessKeyId, secretAccessKey, sessionToken, regions });
      if (result.ok) {
        setDone(true);
        setWarnings(result.warnings);
        setIncomplete(result.incomplete);
      } else {
        setError(result.message);
        const field = fieldForCode(result.code);
        setErrorField(field);
        if (field) setFocusRequest((count) => count + 1);
      }
    } finally {
      setSecretAccessKey("");
      setSessionToken("");
      setWarningArmed(false);
      submitting.current = false;
    }
  }

  return (
    <form className="wb-form" onSubmit={onSubmit} aria-label="Connect an AWS account">
      <div className="wb-field">
        <label htmlFor={keyId}>Access key ID</label>
        <input id={keyId} ref={keyRef} className="wb-input" type="text" autoComplete="off" autoCapitalize="off" spellCheck={false}
          aria-invalid={errorField === "key"} aria-describedby={errorField === "key" ? errorId : undefined}
          value={accessKeyId} onChange={(event) => { setAccessKeyId(event.target.value); setWarningArmed(true); if (errorField === "key") setErrorField(null); }} disabled={scanning} required />
      </div>
      <div className="wb-field">
        <label htmlFor={secretId}>Secret access key</label>
        <input id={secretId} ref={secretRef} className="wb-input" type="password" autoComplete="off" autoCapitalize="off" spellCheck={false}
          aria-invalid={errorField === "secret"} aria-describedby={errorField === "secret" ? errorId : undefined}
          value={secretAccessKey} onChange={(event) => { setSecretAccessKey(event.target.value); if (errorField === "secret") setErrorField(null); }} disabled={scanning} required />
      </div>
      <div className="wb-field">
        <label htmlFor={tokenId}>Session token (optional)</label>
        <input id={tokenId} ref={tokenRef} className="wb-input" type="password" autoComplete="off" autoCapitalize="off" spellCheck={false}
          aria-describedby={[showTokenWarning ? tokenErrorId : null, errorField === "token" ? errorId : null, tokenHintId].filter(Boolean).join(" ")}
          aria-invalid={showTokenWarning || errorField === "token"}
          aria-required={needsToken} value={sessionToken}
          onChange={(event) => { setSessionToken(event.target.value); setWarningArmed(true); if (errorField === "token") setErrorField(null); }} disabled={scanning} />
        <span id={tokenHintId} className="wb-hint">Needed only for temporary credentials (access key IDs starting with ASIA).</span>
        {/* Always mounted so the message is announced when it appears. */}
        <span id={tokenErrorId} className="wb-field-error" aria-live="polite">
          {showTokenWarning ? "This access key ID starts with ASIA, which means temporary credentials. AWS also needs the matching session token." : ""}
        </span>
      </div>

      <fieldset className="wb-fieldset" disabled={scanning}>
        <legend>Regions</legend>
        <label className="wb-choice">
          <input type="radio" name="aws-region-mode" checked={regionMode === "all"} onChange={() => setRegionMode("all")} />
          <span>All enabled regions</span>
        </label>
        <label className="wb-choice">
          <input type="radio" name="aws-region-mode" checked={regionMode === "specific"} onChange={() => setRegionMode("specific")} />
          <span>Specific regions</span>
        </label>
        {regionMode === "specific" ? (
          <div className="wb-checkgrid" role="group" aria-label="Regions to scan">
            {COMMON_REGIONS.map((code) => (
              <label key={code} className="wb-choice">
                <input type="checkbox" checked={selectedRegions.includes(code)} onChange={() => toggleRegion(code)} />
                <span className="wb-mono">{code}</span>
              </label>
            ))}
          </div>
        ) : null}
        <span className="wb-hint">
          {regionMode === "all"
            ? "Every region enabled for the account is scanned, plus S3 and cost data."
            : "A selected region that is not enabled for the account is reported as skipped. S3 and cost data are always included."}
        </span>
      </fieldset>

      <CredentialNotice />
      <p className="wb-note">{GUIDANCE}</p>
      <div className="wb-form-actions">
        <ScanButton busy={scanning} blocked={showTokenWarning}>Scan AWS account</ScanButton>
        <span className="wb-note">{AWS_COST_NOTE}</span>
      </div>
      <p className="wb-note" role="status">
        {scanning ? `Scanning ${regionMode === "all" ? "all enabled regions" : "the selected regions"}. This can take up to 2 minutes.` : ""}
      </p>
      <FormStatus error={error} errorId={errorId} done={done} warnings={warnings} incomplete={incomplete} />
    </form>
  );
}
