'use client';

import Link from "next/link";
import { useState } from "react";
import { isAvailable, PROVIDERS } from "../lib/providers";
import { money } from "../lib/format";
import { useWorkbench } from "../state/WorkbenchContext";

export default function Home() {
  const [step, setStep] = useState(0);
  const {
    provider, loading,
    accessKeyId, setAccessKeyId, secretAccessKey, setSecretAccessKey, sessionToken, setSessionToken, region, setRegion,
    gcpProjectId, setGcpProjectId, gcpBillingTable, setGcpBillingTable, gcpServiceAccountKey, setGcpServiceAccountKey,
    message, accountId, costs, scan, costError,
    selectProvider, connectAWS, connectGCP,
  } = useWorkbench();

  const maxServiceCost = Math.max(1, ...(costs?.services.map((item) => Math.abs(item.amount)) ?? [1]));
  const maxDailyCost = Math.max(1, ...(costs?.daily.map((item) => item.amount) ?? [1]));
  const maxBarCost = Math.max(1, ...(costs?.services.slice(0, 8).map((item) => item.amount) ?? [1]));

  return (
    <main className="setup-container">
      <section className="setup-card">
        <p className="eyebrow">Cloud Cost Optimization</p>
        <div className="steps"><span className={step === 0 ? "step active" : "step"}>1</span><span className="step-line" /><span className={step === 1 ? "step active" : "step"}>2</span><span className="step-line" /><span className={step === 2 ? "step active" : "step"}>3</span></div>
        {step === 0 ? (
          <>
            <div className="hero-orb" aria-hidden="true"><span className="hero-orb-inner">↗</span></div>
            <p className="hero-kicker">CLOUD SPEND, MADE CLEAR</p>
            <h1 className="hero-title">Understand your cloud costs. <span>Optimize with confidence.</span></h1>
            <p className="subtitle hero-subtitle">Explore your AWS and Google Cloud usage, spot potential savings, and turn cost data into clear, actionable reports — all in one place.</p>
            <div className="hero-features">
              <div className="hero-feature"><span className="feature-icon">⌁</span><div><strong>Cost visibility</strong><p>Review spend trends and service-level costs.</p></div></div>
              <div className="hero-feature"><span className="feature-icon">↘</span><div><strong>Optimization insights</strong><p>Find resources and usage worth reviewing.</p></div></div>
              <div className="hero-feature"><span className="feature-icon">▤</span><div><strong>Clear reports</strong><p>See charts, findings, and suggested next steps.</p></div></div>
            </div>
            <div className="hero-clouds"><span className="cloud-chip aws-chip"><span>aws</span> Amazon Web Services</span><span className="cloud-chip gcp-chip"><span>G</span> Google Cloud</span></div>
            <button className="primary-button hero-cta" onClick={() => setStep(1)}>Get started <span aria-hidden="true">→</span></button>
            <p className="hero-footnote">Connect a cloud account to begin your analysis. Results depend on your permissions and available billing data.</p>
          </>
        ) : step === 1 ? (
          <>
            <h1>Select your cloud</h1>
            <p className="subtitle">Choose the cloud provider you want to connect.</p>
            <div className="provider-list">
              {PROVIDERS.map((item) => (
                <button key={item.id} disabled={!item.available || loading} className={provider === item.id ? "provider selected" : "provider"} onClick={() => selectProvider(item.id)}>
                  <span className="provider-logo">{item.logo}</span>
                  <span><strong>{item.name}</strong><small>{item.available ? "Connect and analyze your cloud costs" : "Coming soon - not yet available"}</small></span>
                  <span className="radio">{provider === item.id ? "✓" : ""}</span>
                </button>
              ))}
            </div>
            <button className="primary-button" disabled={!isAvailable(provider)} onClick={() => { if (isAvailable(provider)) setStep(2); }}>Continue to connect</button>
          </>
        ) : (
          <>
            <button className="back-button" disabled={loading} onClick={() => setStep(1)}>← Back</button>
            <h1>Connect {provider}</h1>
            <p className="subtitle">Connect your account to review actual spend and supported resource checks.</p>
            {provider === "AWS" && (
              <>
                <div className="form">
                  <label>Access Key ID<input autoComplete="off" value={accessKeyId} onChange={(e) => setAccessKeyId(e.target.value)} placeholder="Enter AWS Access Key ID" /></label>
                  <label>Secret Access Key<input type="password" autoComplete="new-password" value={secretAccessKey} onChange={(e) => setSecretAccessKey(e.target.value)} placeholder="Enter AWS Secret Access Key" /></label>
                  <label>Session Token<input type="password" autoComplete="off" value={sessionToken} onChange={(e) => setSessionToken(e.target.value)} placeholder="Optional. Required for temporary credentials" /></label>
                  <label>AWS Region<input value={region} onChange={(e) => setRegion(e.target.value)} placeholder="ap-south-1" /></label>
                </div>
                {accessKeyId.trim().startsWith("ASIA") && !sessionToken.trim() && (
                  <p className="security-note" role="status">This Access Key ID starts with ASIA, which means temporary credentials. AWS also requires the matching Session Token for these keys. Paste it into the Session Token field.</p>
                )}
                <button className="primary-button" disabled={loading || !accessKeyId || !secretAccessKey || !region} onClick={connectAWS}>{loading ? "Exploring AWS account..." : "Connect and analyze AWS"}</button>
                {message && <p className="connection-message">{message}</p>}
                {costError && <p className="connection-message error-message">{costError}</p>}
                {loading && <p className="security-note">Loading Cost Explorer billing data and scanning supported resource types. Large accounts may take some time.</p>}
                {costs && (
                  <section className="cost-dashboard" aria-live="polite">
                    <h2>AWS Cost Overview</h2>
                    <p className="subtitle">Account {accountId} · Month to date · {costs.source}</p>
                    <div className="cost-total"><small>Total month-to-date spend</small><strong>{money(costs.total, costs.currency)}</strong><small>{costs.period.start} through today. Billing data can be delayed.</small></div>
                    <h3>Daily spend trend</h3>
                    {costs.daily.length ? (
                      <div className="daily-chart" role="img" aria-label="Daily AWS spend bar chart">
                        {costs.daily.map((item) => (
                          <div className="daily-chart-item" key={item.date} title={`${item.date}: ${money(item.amount, costs.currency)}`}>
                            <span className="daily-bar" style={{ height: `${Math.max(3, item.amount / maxDailyCost * 100)}%` }} />
                            <small>{item.date.slice(-2)}</small>
                          </div>
                        ))}
                      </div>
                    ) : <p>No daily spend data returned for this period.</p>}
                    <h3>Cost by AWS service</h3>
                    {costs.services.length ? (
                      <div className="service-chart">
                        {costs.services.map((item) => (
                          <div className="service-chart-row" key={item.service}>
                            <div className="service-chart-label"><span>{item.service}</span><strong>{money(item.amount, item.currency)}</strong></div>
                            <div className="bar-track"><div className="service-bar" style={{ width: `${Math.max(1, Math.abs(item.amount) / maxServiceCost * 100)}%` }} /></div>
                          </div>
                        ))}
                      </div>
                    ) : <p>No service-level charges returned. Billing data may not be available yet.</p>}
                    <p className="security-note">{costs.note} Values reflect AWS billing data, not live metering.</p>
                  </section>
                )}
                {scan && (
                  <section className="cost-dashboard">
                    <h2>Optimization findings</h2>
                    <p className="subtitle">Resource scan for region {region}</p>
                    <div className="finding-summary">
                      <div><strong>{scan.findings.length}</strong><small>Items to review</small></div>
                      <div><strong>{scan.scan_status.filter((x) => x.status === "scanned").length}</strong><small>Checks completed</small></div>
                    </div>
                    {scan.findings.length ? (
                      <div className="findings-list">
                        {scan.findings.map((finding) => (
                          <article className="finding" key={`${finding.service}-${finding.id}`}>
                            <div className="finding-heading"><span className="finding-service">{finding.service}</span><span className={`risk risk-${finding.risk}`}>{finding.risk} risk</span></div>
                            <h3>{finding.title}</h3>
                            <p>{finding.detail}</p>
                            <p><strong>Suggested action:</strong> {finding.action}</p>
                            {finding.estimated_monthly_saving !== null && <p><strong>Estimated monthly saving:</strong> {money(finding.estimated_monthly_saving, costs?.currency ?? "USD")}</p>}
                            {finding.estimated_monthly_saving === null && <small>Saving estimate not yet calculated.</small>}
                          </article>
                        ))}
                      </div>
                    ) : <p>No findings from the currently implemented checks. This does not guarantee that the account is fully optimized.</p>}
                    <h3>Scan coverage</h3>
                    <div className="service-cost-list">
                      {scan.scan_status.map((item) => <div className="service-cost-row" key={item.service}><span>{item.service}</span><strong>{item.status.replaceAll("_", " ")}</strong></div>)}
                    </div>
                    <p className="security-note">{scan.note}</p>
                  </section>
                )}
              </>
            )}
            {provider === "GCP" && <>
              <div className="form">
                <label>GCP Project ID<input value={gcpProjectId} onChange={(e) => setGcpProjectId(e.target.value)} placeholder="my-gcp-project-id" /></label>
                <label>BigQuery Billing Export Table ID (optional for inventory)<input value={gcpBillingTable} onChange={(e) => setGcpBillingTable(e.target.value)} placeholder="billing-project.dataset.gcp_billing_export_v1_XXXXXX" /></label>
                <label>Service Account JSON Key (optional)<textarea value={gcpServiceAccountKey} onChange={(e) => setGcpServiceAccountKey(e.target.value)} placeholder="Paste test service-account JSON key" rows={5} autoComplete="off" /></label>
              </div>
              <p className="security-note">Testing only: this page uses HTTP, so a private key can be intercepted. Use only a temporary test-project key with least privilege; never use production credentials. Prefer VM Application Default Credentials and enable HTTPS before broader use. The key field is cleared after the request.</p>
              <button className="primary-button" disabled={loading || gcpProjectId.trim().length < 3} onClick={connectGCP}>{loading ? "Exploring GCP project..." : "Connect and analyze GCP"}</button>
              {message && <p className="connection-message">{message}</p>}
              {costError && <p className="connection-message error-message">{costError}</p>}
              {costs && <section className="cost-dashboard" aria-live="polite">
                <h2>GCP Cost Overview</h2>
                <p className="subtitle">Project {gcpProjectId} · Month to date · {costs.source}</p>
                <div className="cost-total"><small>Total month-to-date spend</small><strong>{money(costs.total, costs.currency)}</strong><small>{costs.period.start} through today. Billing data can be delayed.</small></div>
                <h3>Daily spend trend</h3>
                {costs.daily.length ? <div className="daily-chart" role="img" aria-label="Daily GCP spend bar chart">{costs.daily.map((item) => <div className="daily-chart-item" key={item.date} title={`${item.date}: ${money(item.amount, costs.currency)}`}><span className="daily-bar" style={{ height: `${Math.max(3, item.amount / Math.max(1, ...costs.daily.map((d) => d.amount)) * 100)}%` }} /><small>{item.date.slice(-2)}</small></div>)}</div> : <p>No daily spend data returned.</p>}
                <h3>Cost by GCP service</h3>
                {costs.services.length ? <div className="service-chart">{costs.services.map((item) => <div className="service-chart-row" key={item.service}><div className="service-chart-label"><span>{item.service}</span><strong>{money(item.amount, item.currency)}</strong></div><div className="bar-track"><div className="service-bar" style={{ width: `${Math.max(1, Math.abs(item.amount) / Math.max(1, ...costs.services.map((s) => Math.abs(s.amount))) * 100)}%` }} /></div></div>)}</div> : <p>Billing export may not be configured or may not contain data yet.</p>}
                <p className="security-note">{costs.note}</p>
              </section>}
              {scan && <section className="cost-dashboard"><h2>GCP Optimization Findings</h2><p className="subtitle">Project {gcpProjectId}</p>
                <div className="finding-summary"><div><strong>{scan.findings.length}</strong><small>Resources to review</small></div><div><strong>{scan.scan_status.filter((x) => x.status === "scanned").length}</strong><small>Checks completed</small></div></div>
                {scan.findings.length ? <div className="findings-list">{scan.findings.map((finding) => <article className="finding" key={`${finding.service}-${finding.id}`}><div className="finding-heading"><span className="finding-service">{finding.service}</span><span className={`risk risk-${finding.risk}`}>{finding.risk} risk</span></div><h3>{finding.title}</h3><p>{finding.detail}</p><p><strong>Suggested action:</strong> {finding.action}</p><small>Saving estimate not yet calculated.</small></article>)}</div> : <p>No running Compute Engine VMs were returned by the current check.</p>}
                <p className="security-note">{scan.note}</p>
              </section>}
            </>}
            {(costs || scan) && (
              <Link href="/investigate" className="primary-button" style={{ display: "block", textAlign: "center", textDecoration: "none" }}>
                Open results in the workbench
              </Link>
            )}
            <p className="security-note">Credentials are used for these requests and are not persisted by this API. Never commit cloud credentials to Git. Use a dedicated read-only IAM role/identity for account analysis.</p>
          </>
        )}
      </section>
    </main>
  );
}
