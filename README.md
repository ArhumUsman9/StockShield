# StockShield — Enterprise Inventory Management & Stock Loss Detection

**Protect Your Inventory. Prevent Your Losses.**

StockShield is a full-stack inventory governance, batch expiry monitoring, and stock loss detection platform built with **Next.js 15 (React 19, TypeScript, Tailwind CSS v4)**, **Python 3 FastAPI + SQLAlchemy 2.0 + Alembic**, and **PostgreSQL / AWS Free-Tier Serverless Infrastructure**.

## Architecture

- **Frontend (`app/`, `components/`, `lib/`)**: Next.js 15 App Router UI using React Hook Form, Zod, TanStack Query, and a server-side API proxy (`app/api/v1/[...path]/route.ts`) forwarding requests to FastAPI.
- **Backend (`backend/app/`)**: Modular FastAPI REST API (`auth`, `users`, `dashboard`, `catalog`, `batches`, `movements`, `stock_counts`, `alerts`, `reports`), SQLAlchemy 2.0 ORM (15 tables), Mangum AWS Lambda adapter (`app.main.handler`), and EventBridge worker (`jobs.expiry_worker.lambda_handler`).
- **Detection Engines (`backend/app/detection/`)**:
  - **Expiry Engine**: Categorizes batches across 5 risk tiers (`EXPIRED`, `CRITICAL`, `WARNING`, `WATCH`, `HEALTHY`), prevents duplicate unresolved alerts, and computes potential loss values.
  - **Loss & Shrinkage Engine**: Scores stock movements deterministically across 5 anomaly rules (`LARGE_ADJUSTMENT`, `FREQUENT_WRITEDOWNS`, `AFTER_HOURS`, `HIGH_VALUE_REDUCTION`, `REPEATED_SMALL_ADJUSTMENTS`), freezes negative-stock attempts, escalates high-value write-downs to Manager/Super Admin approvals, and records immutable audit logs.
- **AWS Free-Tier Infrastructure (`infra/template.yaml`, `infra/amplify.yml`)**: SAM template provisioning API Gateway HTTP API, Lambda (ARM64), private RDS PostgreSQL (`db.t4g.micro`), Cognito User Pool, private S3 reports bucket + free S3 Gateway VPC endpoint, SNS + SQS (+ DLQ), EventBridge daily expiry schedule, Secrets Manager, CloudWatch Logs (14-day retention) & Alarm, and AWS Budgets alerting—with **zero** NAT Gateways, RDS Proxy, Load Balancers, or EC2 instances.

## Local Quickstart

```bash
chmod +x scripts/setup.sh
./scripts/setup.sh
npm run dev
```

Open `http://localhost:3000`. On first run, StockShield presents the **First-Run Workspace Initialization** screen to create your Super Admin account, organization, and optional starter dataset.

### Local PostgreSQL with Docker Compose

```bash
docker compose up --build
```

## Testing

```bash
# Backend unit & API integration tests (Pytest)
backend/.venv/bin/pytest backend/tests -v

# Frontend validation & domain tests (Vitest + node:test)
npm test
npx --yes tsx --test lib/inventory-engine.test.ts
```

## AWS SAM Deployment

```bash
sam build -t infra/template.yaml
sam deploy --guided -t infra/template.yaml
```

> **Note on VPC Lambda networking**: RDS stays private inside the VPC without a paid NAT Gateway or paid VPC Interface Endpoints. S3 access uses the free S3 Gateway VPC endpoint. Configure `BACKEND_API_URL` in AWS Amplify to point to the outputted `ApiGatewayUrl`.
