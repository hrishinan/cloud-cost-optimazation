'use client';

import { useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { COMMON_REGIONS } from "../../lib/regions";
import { useWorkbench } from "../../state/WorkbenchContext";
import { AWS_COST_NOTE, CredentialNotice, FormStatus, GUIDANCE, ScanButton } from "./ScanFormParts";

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
  const tokenRef = useRef<HTMLInputElement>(null);

  const [accessKeyId, setAccessKeyId] = useState("");
  const [secretAccessKey, setSecretAccessKey] = useState("");
  const [sessionToken, setSessionToken] = useState("");
  const [regionMode, setRegionMode] = useState<"all" | "specific">("all");
  const [selectedRegions, setSelectedRegions] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  const submitting = useRef(false);

  // Temporary credentials (access key IDs starting with ASIA) are rejected by AWS without the
  // matching session token. Long-term keys (AKIA...) do not need one. The key ID itself is only
  // ever shown in its own input; the messages below never repeat it.
  const needsToken = accessKeyId.trim().startsWith("ASIA") && !sessionToken.trim();

  function toggleRegion(code: string) {
    setSelectedRegions((current) => (current.includes(code) ? current.filter((item) => item !== code) : [...current, code]));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || scanning) return;
    if (needsToken) {
      tokenRef.current?.focus();
      return;
    }
    submitting.current = true;
    setError("");
    setWarnings([]);
    setDone(false);
    try {
      const regions = regionMode === "all" ? "all" : selectedRegions;
      const result = await runScan({ provider: "AWS", accessKeyId, secretAccessKey, sessionToken, regions });
      if (result.ok) {
        setDone(true);
        setWarnings(result.warnings);
      } else {
        setError(result.message);
      }
    } finally {
      setSecretAccessKey("");
      setSessionToken("");
      submitting.current = false;
    }
  }

  return (
    <form className="wb-form" onSubmit={onSubmit} aria-label="Connect an AWS account">
      <div className="wb-field">
        <label htmlFor={keyId}>Access key ID</label>
        <input id={keyId} className="wb-input" type="text" autoComplete="off" autoCapitalize="off" spellCheck={false}
          value={accessKeyId} onChange={(event) => setAccessKeyId(event.target.value)} disabled={scanning} required />
      </div>
      <div className="wb-field">
        <label htmlFor={secretId}>Secret access key</label>
        <input id={secretId} className="wb-input" type="password" autoComplete="off" autoCapitalize="off" spellCheck={false}
          value={secretAccessKey} onChange={(event) => setSecretAccessKey(event.target.value)} disabled={scanning} required />
      </div>
      <div className="wb-field">
        <label htmlFor={tokenId}>Session token (optional)</label>
        <input id={tokenId} ref={tokenRef} className="wb-input" type="password" autoComplete="off" autoCapitalize="off" spellCheck={false}
          aria-describedby={needsToken ? `${tokenErrorId} ${tokenHintId}` : tokenHintId} aria-invalid={needsToken}
          aria-required={needsToken} value={sessionToken} onChange={(event) => setSessionToken(event.target.value)} disabled={scanning} />
        <span id={tokenHintId} className="wb-hint">Needed only for temporary credentials (access key IDs starting with ASIA).</span>
        {/* Always mounted so the message is announced when it appears. */}
        <span id={tokenErrorId} className="wb-field-error" aria-live="polite">
          {needsToken ? "This access key ID starts with ASIA, which means temporary credentials. AWS also needs the matching session token." : ""}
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
        <ScanButton busy={scanning} blocked={needsToken}>Scan AWS account</ScanButton>
        <span className="wb-note">{AWS_COST_NOTE}</span>
      </div>
      <p className="wb-note" role="status">
        {scanning ? `Scanning ${regionMode === "all" ? "all enabled regions" : "the selected regions"}. This can take up to 2 minutes.` : ""}
      </p>
      <FormStatus error={error} done={done} warnings={warnings} />
    </form>
  );
}
