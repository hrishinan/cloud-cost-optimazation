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

> AWS mutations are intentionally not implemented in the MVP. Initial AWS access is read-only.
