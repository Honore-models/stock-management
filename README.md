# Bar & Butchery Management System

A web app for a business that runs a **bar** and a **butchery**. The owner assigns drinks and meat to employees, employees record their day on their phones, and the system works out sales, the money each employee should hand over, stock losses and profit.

Built with **Next.js 16 (App Router, server actions)**, **TypeScript**, **Tailwind CSS**, shadcn/ui-style components, **Supabase** (Postgres and Auth), **Zod** and **Recharts**. Frontend and backend live in one Next.js app, so it deploys to **Vercel** as one project.

Currency: **RWF** · Time zone: **Africa/Kigali**

---

## How it works

| Step | Who | Where |
|---|---|---|
| 1. Add products, then record purchases (adds stock and sets the weighted average cost) | Owner | Products, Inventory |
| 2. Open a daily session: choose the employee and the stock given | Owner | Daily sessions → Open session |
| 3. Confirm the stock was received | Employee | My day |
| 4. During the day: more stock (owner), sales and waste reports (employee) | Both | Session page / Sales / Waste |
| 5. Submit closing stock (bar: bottles left; butchery: kg sold and kg left) | Employee | Closing |
| 6. Submit payment: cash, MoMo, credit sales, expenses paid from cash | Employee | Payment |
| 7. Review: approve waste, resolve discrepancies, confirm the money received | Owner | Session page / Payments |
| 8. Close the session. Verified remaining stock goes back to the store at its original cost | Owner | Session page |

### Key rules (enforced in the database)

- **Bar quantities are whole numbers. Meat weights are decimals** (`numeric(12,3)`). Money is `numeric(14,2)`.
- **Stock cannot be assigned beyond what is in the store.** Every stock or money change runs in a database function, in one transaction with row locks, so nothing is deducted twice.
- **Assigning stock moves responsibility; it is not a sale.** Every transfer is written to `stock_movements` (store → employee → customer, loss or back to the store).
- **Sales:** `sold = given + added − returned − approved removals − remaining`. When no sales were recorded, bar sales are inferred from the count and flagged for review. Missing stock opens a **discrepancy**. The owner either charges it as a sale (the employee owes the money) or records it as a loss.
- **Expected handover** = revenue + opening float − payments made directly to the owner − credit sales − approved expenses paid from cash − float kept. MoMo received by the employee is reconciled separately from cash.
- **A submitted payment does not count as money received.** It counts only after the owner confirms the amount actually received.
- **Profit after recorded costs** = revenue − cost of goods sold − stock losses − expenses. Unsold stock stays in inventory. Shared expenses are deducted once, in the combined figures. Employee shortfalls and unpaid customer credit are reported separately, not as operating losses.
- **Closed sessions are locked.** A trigger blocks any edit. Owner corrections go through audited functions that record the old value, the new value, the reason, the time and the user in `audit_logs`.
- **Permissions are enforced in Postgres** (row-level security and function checks), not only in the UI. Employees can read only their own sessions. They cannot change prices, costs, assignments or confirmed payments.

---

## Setup

### 1. Create a Supabase project

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** and run these files in order:
   - `supabase/migrations/0001_schema.sql`
   - `supabase/migrations/0002_functions.sql`
   - `supabase/migrations/0003_security.sql`
   - optional: `supabase/seed.sql` (sample products with illustrative prices)

   With the Supabase CLI you can run `supabase link` and then `supabase db push` instead.
3. In **Authentication → Providers → Email**, turn **off** "Allow new users to sign up". Accounts are created only by the owner inside the app.

### 2. Configure environment variables

```bash
cp .env.example .env.local
```

Fill in the values from **Project Settings → API**:

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public anon key (database policies protect the data) |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server only.** Creates employee accounts and the first owner. Never give it a `NEXT_PUBLIC_` prefix. |
| `STAFF_EMAIL_DOMAIN` | Optional. Employees sign in with a username, which maps to `username@<domain>`. No email is ever sent. |

### 3. Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000. On first run, the login page links to **/setup**, where you create the owner account. That page works only while no owner exists. After that, add employees under **Employees**.

### 4. Deploy to Vercel

1. Push the repository to GitHub.
2. In Vercel, choose **Add New → Project** and import the repository. The Next.js framework is detected automatically.
3. Add the same environment variables under **Settings → Environment Variables**. Mark `SUPABASE_SERVICE_ROLE_KEY` as sensitive.
4. Deploy.

---

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run lint` | ESLint |
| `npm run typecheck` | Generate route types and run the TypeScript check |
| `npm run test:db` | Runs every migration in PGlite (Postgres in WASM) and walks through a full bar and butchery day: assignment, waste, inferred sales, discrepancies, MoMo and credit, payment confirmation, closing, carry-forward, audited corrections, permissions and reports |

## Project structure

```
supabase/
  migrations/        schema, business-logic functions, row-level security
  seed.sql           sample products
  tests/             database scenario test
src/
  proxy.ts           refreshes the auth session and redirects visitors who are not signed in
  app/
    (owner)/         dashboard, bar, butchery, products, inventory, sessions,
                     payments, expenses, employees, reports, activity, settings
    (employee)/my/   mobile pages: today, sales, waste, closing, payment, history
    actions/         server actions (Zod-validated, call the database functions)
    api/reports/     CSV export
    login, setup
  components/        UI primitives (ui/), forms, shells, charts
  lib/               Supabase clients, auth helpers, queries, reports, formatting
```

## Pages

**Owner:** Dashboard · Bar · Butchery · Products · Inventory · Daily sessions · Payments · Expenses · Employees · Reports (sales by day/week/month, profit and loss, product performance, inventory movement, employee payments, stock loss and waste; print/PDF and CSV) · Activity log · Settings

**Employee (mobile-first):** My day · Record sales · Report waste · Closing stock · Submit payment · My history. Closing and payment entries are saved on the phone until they are submitted, so a dropped connection does not lose them.

## Notes

- Purchase cost uses the **weighted average cost**. Each session stores the cost and price at the moment the stock was assigned, so closed reports do not change when prices change later. Price history is kept in `product_prices`.
- Employees can read product rows, which include the average cost column. The employee screens never show cost. To hide cost from employees at the database level too, move cost into an owner-only table or view.
- MoMo is recorded manually. There is no automatic MoMo integration.
