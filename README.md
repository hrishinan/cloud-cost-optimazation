# Cloud Cost Optimization

Cloud cost optimization SaaS MVP.

## MVP goals
- AWS account onboarding using a read-only cross-account IAM role
- AWS cost dashboard
- Resource inventory
- Optimization recommendations
- Estimated monthly savings
- Approval workflow before any future automated action

## Stack
- Frontend: Next.js + TypeScript
- Backend: FastAPI + Python
- Database: PostgreSQL
- Local development: Docker Compose
- Cloud integration: AWS SDK (boto3)
- Infrastructure: Terraform (planned)

## Run locally

> **Local only. Do not expose these ports until auth and TLS exist.**
> All ports are bound to 127.0.0.1.

1. Copy the example environment file and check the ports:

   ```bash
   cp .env.example .env
   ```

   | Variable | Default | Used for |
   |---|---|---|
   | `FRONTEND_HOST_PORT` | 3417 | Web UI |
   | `BACKEND_HOST_PORT` | 8417 | API |
   | `POSTGRES_HOST_PORT` | 5417 | PostgreSQL |

2. Start everything:

   ```bash
   docker compose up --build
   ```

   `NEXT_PUBLIC_API_URL` is baked into the frontend at build time. After changing a port or that URL, run `docker compose up --build` again.

3. Open:
   - Frontend: http://localhost:3417
   - API docs: http://localhost:8417/docs

### Without Docker

```bash
# Backend (from backend/)
uvicorn app.main:app --reload --host 127.0.0.1 --port 8417

# Frontend (from frontend/)
npm run dev      # http://localhost:3417
```

Set `CORS_ORIGINS` (comma-separated) if the frontend runs on another origin. The default is `http://localhost:3417,http://127.0.0.1:3417`.

## Required AWS permissions

The all-regions scan (`POST /api/cloud/aws/inventory`) and the older AWS endpoints call only these
read-only actions:

| Purpose | IAM actions |
|---|---|
| Credential check | `sts:GetCallerIdentity` |
| Region list | `ec2:DescribeRegions` |
| EC2, EBS, Elastic IPs, NAT gateways | `ec2:DescribeInstances`, `ec2:DescribeVolumes`, `ec2:DescribeSnapshots`, `ec2:DescribeAddresses`, `ec2:DescribeNatGateways` |
| Load balancers (v2 and classic) | `elasticloadbalancing:DescribeLoadBalancers` |
| RDS | `rds:DescribeDBInstances` |
| Lambda | `lambda:ListFunctions` |
| EKS | `eks:ListClusters`, `eks:DescribeCluster` |
| S3 (bucket names and regions only) | `s3:ListAllMyBuckets`, `s3:GetBucketLocation` |
| CPU metrics | `cloudwatch:GetMetricData` (the older endpoint also uses `cloudwatch:GetMetricStatistics`) |
| Cost | `ce:GetCostAndUsage` |

These actions are covered by the AWS managed `ReadOnlyAccess` policy (confirm this in your own
account's IAM console). A narrower custom policy with just the actions above also works. A missing
permission shows up as `access_denied` for that region and service; the rest of the scan continues.
The app only issues read-only calls. It does not check what permissions the credentials you supply
actually have, so use a dedicated identity with read-only permissions.

Each scan makes Cost Explorer requests (about $0.01 each) plus a few hundred other read-only API calls
for an account with many regions.

> AWS mutations are intentionally not implemented in the MVP. Initial AWS access is read-only.
