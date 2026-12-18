import { READ_ONLY_WORDING } from "../../lib/copy";
import { Icon } from "../icons";
import { Badge, Panel } from "../ui/primitives";

// Shown on the Accounts page while the session has no scans (decision D-UI-5). It states only what
// the backend does today (see routes.py checks) and makes no claim about permissions.
export function IntroPanel() {
  return (
    <Panel>
      <div className="wb-panel-head">Connect a cloud account</div>
      <div className="wb-panel-body wb-intro">
        <p>
          CloudIntel Workbench reviews one AWS account or one GCP project at a time. A scan loads month-to-date
          spend from the provider&apos;s billing data and runs the checks listed below. Savings are not estimated yet.
        </p>
        <div className="wb-intro-grid">
          <div>
            <h2>AWS</h2>
            <p>Needs an access key ID, a secret access key and, for temporary credentials, a session token.</p>
            <ul>
              <li>All enabled regions, or the ones you choose: EC2 instances, EBS volumes and snapshots, Elastic IPs, NAT gateways, load balancers, RDS, Lambda, EKS and S3 bucket names.</li>
              <li>Findings: low-CPU instances, unattached volumes and unassociated Elastic IPs.</li>
              <li>Cost Explorer: month-to-date cost by service, by region and by day.</li>
            </ul>
          </div>
          <div>
            <h2>GCP</h2>
            <p>Needs a project ID and a service account JSON key. A billing export table is optional.</p>
            <ul>
              <li>BigQuery billing export: month-to-date cost, only when a table is given.</li>
              <li>Running Compute Engine VMs in the project.</li>
            </ul>
          </div>
        </div>
        <p className="wb-note">
          Results stay in this browser tab and are lost on reload. Credentials are not kept after a scan, so a rescan needs them again.
        </p>
        <Badge tone="amber" title={READ_ONLY_WORDING}>
          <Icon name="shield-check" size={12} />
          {READ_ONLY_WORDING}
        </Badge>
      </div>
    </Panel>
  );
}
