# Smart Restaurant — QR-Based Ordering System

A full-stack contactless dining platform built according to the PRD:
- **Customer QR Web App** (`/t/[restaurantId]/[tableToken]`): Zero-login, zero-app-install menu with shared table sessions, veg/non-veg/spice/allergen/price filters, customisations (variants & add-ons), idempotent ordering, 60-second cancel window, live order status, Call Waiter / Request Items / Request Bill, Cashfree Online Payment Adapter (UPI/Cards/NetBanking/Wallets with HMAC-SHA256 verified webhooks) & Pay by Cash, GST Digital Receipt, and Google Review + private feedback routing.
- **Manager Portal** (`/manager`): Real-time Socket.IO order feed with audio chimes & fallback polling/offline banner, Table Floor Grid, Waiter/Bill Alerts panel, Billing/Discounts/Cash Settlement/Refunds, Staff-assisted ordering, Menu Manager (with image upload & instant sold-out switch), Table & QR Manager (PNG download, printable table tent card, QR revoke/regenerate), Analytics & CSV Reports, and Staff/Restaurant Settings.
- **Kitchen Display System (KDS)** (`/kds`): Full-screen FIFO ticket queue with colour-coded elapsed timers (`<10m` green, `10–20m` amber, `>20m` red) and one-tap status progression.

## Local Quick Start (SQLite)

1. **Install dependencies**
   ```bash
   npm run install:all
   ```
2. **Initialize empty database**
   ```bash
   npm run db:push
   ```
3. **Run both API (port 4000) and Web App (port 3000)**
   ```bash
   npm run dev
   ```
4. **First-Run Setup**: Open [http://localhost:3000/manager/login](http://localhost:3000/manager/login) to create your Restaurant profile and Owner account, then add your menu categories/items, tables, QR codes, and staff members in the Manager Portal.

## Automated Tests
```bash
npm test
```

---

## Production Deployment

### Option 1: Docker Compose (PostgreSQL + Backend + Frontend)
1. Copy `.env.example` to `.env` and set strong production secrets:
   - `NODE_ENV=production`
   - `JWT_SECRET` (32+ random characters)
   - `TABLE_TOKEN_SECRET` (32+ random characters)
   - `POSTGRES_PASSWORD`
   - `CORS_ORIGIN`, `APP_BASE_URL`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SOCKET_URL` (your live HTTPS domains)
2. Start the stack:
   ```bash
   docker compose up -d --build
   ```
   The backend automatically pushes `backend/prisma/schema.postgresql.prisma` to PostgreSQL on boot and runs `/api/health` DB readiness checks. On first visit to `/manager/login`, complete the one-time Restaurant & Owner Setup.

### Option 2: Vercel (Frontend) + Railway or Render (Backend + PostgreSQL)
- **Backend (`backend/`)**:
  - Uses [backend/railway.json](backend/railway.json) or root [render.yaml](render.yaml) with [backend/prisma/schema.postgresql.prisma](backend/prisma/schema.postgresql.prisma).
  - Required env vars: `NODE_ENV=production`, `DATABASE_URL` (PostgreSQL), `JWT_SECRET`, `TABLE_TOKEN_SECRET`, `CORS_ORIGIN`, `APP_BASE_URL`, `API_BASE_URL`.
  - Healthcheck endpoint: `GET /api/health` (verifies database connectivity).
- **Frontend (`frontend/`)**:
  - Uses [frontend/vercel.json](frontend/vercel.json). Set root directory to `frontend`.
  - Required env vars: `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SOCKET_URL` pointing to your deployed backend URL.

### Payment Gateway Configuration (Cashfree / Razorpay)
- In sandbox/dev without `CASHFREE_APP_ID` and `CASHFREE_SECRET_KEY`, online payments use the built-in signed-webhook Sandbox Checkout Simulator (`/t/.../pay-sandbox/[orderId]`).
- For live Cashfree payments:
  1. Complete business KYC (PAN, GSTIN, FSSAI, bank account) with Cashfree.
  2. Set `CASHFREE_ENV=production`, `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, and `CASHFREE_WEBHOOK_SECRET`.
  3. Configure Cashfree Webhook URL to `https://<your-api-domain>/api/webhooks/cashfree`.
