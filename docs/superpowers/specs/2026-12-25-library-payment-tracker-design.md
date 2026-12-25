# Self-Study Centre & Library Payment Tracking System — Design Spec

**Date:** 2026-12-25  
**Project Root:** `D:\Work\Library software`  
**Status:** Draft for Review

---

## 1. Purpose & Scope

A **single-centre, local/self-hosted web application** for reception and admin staff of a self-study centre or reading library to manage:
- Numbered seats with multiple non-overlapping shifts (e.g., Morning, Afternoon, Evening, Full Day).
- Month-based membership renewals (1, 3, 6, or any custom integer `N` months) keeping each student's dedicated seat and shift.
- Flexible fee plans, partial/installment payments, and pending due-date tracking.
- **Phone-first payment confirmation receipts:** Immediately after recording a payment, prompt staff to send a digital receipt (including amount paid, remaining balance if any, seat/shift, and exact **expiry date**) straight to the student's phone via **WhatsApp** (`wa.me`) or **SMS** (`sms:` / Copy).
- Customizable WhatsApp/SMS reminder templates for expiring soon, overdue, and pending balance dues.

### Non-Goals (Out of Scope for v1)
- Multi-branch cloud SaaS or student self-service login portal.
- Automated WhatsApp Business API cloud webhooks (uses zero-cost, zero-setup `wa.me` / `sms:` deep links and clipboard copy directly from the desk browser).
- Locker/security deposits, centre expense/P&L accounting, and multi-staff RBAC.
- Heavy PDF receipt designer (phone delivery is the primary receipt channel; a minimal browser-print option remains available only as a secondary action in the payment ledger).

---

## 2. Technical Architecture

### Stack
- **Runtime:** Node.js v24 (single process in production serving both API and static client).
- **Backend (`server/`):** Express + TypeScript + Zod validation + built-in `node:sqlite` (`DatabaseSync`) with zero native compilation required on Windows.
- **Frontend (`client/`):** React + TypeScript + Vite + Tailwind CSS + Lucide icons.
- **Shared (`shared/`):** Pure TypeScript types and unit-tested domain helpers (date/month math, shift time-overlap detection, money minor-unit conversion, message template rendering, and phone/WhatsApp URL formatting).
- **Database:** Single local SQLite file at `data/library.db` (path configurable via `DB_PATH` env var; supports `:memory:` for tests). Includes one-click database backup download from Settings.

### Repository Structure
```text
D:\Work\Library software\
├── package.json              # Root scripts: dev, build, start, test
├── tsconfig.base.json
├── shared/
│   ├── types.ts              # Domain & API DTO types
│   ├── dates.ts              # Month renewal math (clamping, inclusive end_date)
│   ├── overlaps.ts           # Shift minute-range & date-range overlap checks
│   ├── money.ts              # Integer minor-unit (paise) conversion & formatting
│   └── messages.ts           # Receipt/reminder template rendering + wa.me/sms: links
├── server/
│   ├── src/
│   │   ├── index.ts          # Express server + static SPA fallback
│   │   ├── db.ts             # SQLite initialization, schema, migrations, seed
│   │   ├── routes/           # settings, shifts, seats, students, memberships, payments, dashboard
│   │   └── services/         # Transactional membership renewal, payment & void logic
│   └── test/                 # Node test runner unit + API/DB integration tests
├── client/
│   ├── index.html
│   └── src/
│       ├── api.ts            # Typed fetch client
│       ├── App.tsx           # Layout shell + navigation
│       ├── pages/            # Dashboard, SeatsGrid, Students, StudentDetail, Payments, Settings
│       └── components/       # RenewModal, CollectPaymentModal, PhoneReceiptModal, NewStudentModal
├── data/                     # Created at runtime: library.db
└── docs/superpowers/specs/
```

---

## 3. Data Model (SQLite)

All currency values are stored as **integer minor units** (e.g., paise for `₹ INR`, 100 paise = ₹1.00). Dates are stored as `YYYY-MM-DD` strings in local calendar date; timestamps are ISO-8601 UTC strings.

### `settings` (single row, `id = 1`)
- `centre_name TEXT NOT NULL` (default: `'Study Centre'`)
- `centre_phone TEXT NOT NULL DEFAULT ''`
- `centre_address TEXT NOT NULL DEFAULT ''`
- `currency_symbol TEXT NOT NULL DEFAULT '₹'`
- `country_code TEXT NOT NULL DEFAULT '91'` (used when normalizing 10-digit local phone numbers for `wa.me`)
- `receipt_prefix TEXT NOT NULL DEFAULT 'RCP'`
- `expiring_soon_days INTEGER NOT NULL DEFAULT 3`
- `grace_period_days INTEGER NOT NULL DEFAULT 3`
- `auto_prompt_phone_receipt INTEGER NOT NULL DEFAULT 1`
- `template_receipt TEXT NOT NULL`
- `template_expiring TEXT NOT NULL`
- `template_overdue TEXT NOT NULL`
- `template_balance_due TEXT NOT NULL`

### `shifts`
- `id INTEGER PRIMARY KEY AUTOINCREMENT`
- `name TEXT NOT NULL UNIQUE` (e.g., `Morning`, `Afternoon`, `Evening`, `Full Day`)
- `start_minute INTEGER NOT NULL` (0–1439)
- `end_minute INTEGER NOT NULL` (0–1439; if `end_minute <= start_minute`, represents an overnight shift)
- `default_monthly_fee INTEGER NOT NULL` (paise, `>= 0`)
- `color TEXT NOT NULL DEFAULT '#2563eb'`
- `is_active INTEGER NOT NULL DEFAULT 1`
- `created_at TEXT NOT NULL`

### `seats`
- `id INTEGER PRIMARY KEY AUTOINCREMENT`
- `seat_number TEXT NOT NULL UNIQUE` (e.g., `1`, `2`, `A1`)
- `zone TEXT NOT NULL DEFAULT 'General'`
- `is_active INTEGER NOT NULL DEFAULT 1`
- `notes TEXT NOT NULL DEFAULT ''`
- `created_at TEXT NOT NULL`

### `students`
- `id INTEGER PRIMARY KEY AUTOINCREMENT`
- `student_code TEXT NOT NULL UNIQUE` (auto-generated, e.g., `STU-0001`)
- `full_name TEXT NOT NULL`
- `phone TEXT NOT NULL`
- `email TEXT NOT NULL DEFAULT ''`
- `address TEXT NOT NULL DEFAULT ''`
- `id_proof_note TEXT NOT NULL DEFAULT ''`
- `status TEXT NOT NULL CHECK(status IN ('active','inactive')) DEFAULT 'active'`
- `joined_at TEXT NOT NULL` (`YYYY-MM-DD`)
- `notes TEXT NOT NULL DEFAULT ''`
- `created_at TEXT NOT NULL`

### `memberships`
- `id INTEGER PRIMARY KEY AUTOINCREMENT`
- `student_id INTEGER NOT NULL REFERENCES students(id)`
- `seat_id INTEGER NOT NULL REFERENCES seats(id)`
- `shift_id INTEGER NOT NULL REFERENCES shifts(id)`
- `start_date TEXT NOT NULL` (`YYYY-MM-DD`)
- `duration_months INTEGER NOT NULL CHECK(duration_months >= 1)`
- `end_date TEXT NOT NULL` (`YYYY-MM-DD`, inclusive)
- `total_fee INTEGER NOT NULL CHECK(total_fee >= 0)`
- `discount INTEGER NOT NULL DEFAULT 0 CHECK(discount >= 0)`
- `amount_paid INTEGER NOT NULL DEFAULT 0 CHECK(amount_paid >= 0)`
- `cancelled INTEGER NOT NULL DEFAULT 0`
- `renewed_from_id INTEGER REFERENCES memberships(id)`
- `notes TEXT NOT NULL DEFAULT ''`
- `created_at TEXT NOT NULL`

**Derived fields (computed consistently in server responses):**
- `net_fee = max(0, total_fee - discount)`
- `balance_due = max(0, net_fee - amount_paid)`
- `payment_status`:
  - `'paid'` when `balance_due === 0`
  - `'partial'` when `amount_paid > 0 && balance_due > 0`
  - `'unpaid'` when `amount_paid === 0 && net_fee > 0`
- `membership_status` (given local `today`):
  - `'cancelled'` if `cancelled === 1`
  - `'upcoming'` if `today < start_date`
  - `'active'` if `start_date <= today && today <= end_date`
  - `'expired'` if `today > end_date`

### `payments`
- `id INTEGER PRIMARY KEY AUTOINCREMENT`
- `receipt_number TEXT NOT NULL UNIQUE` (sequential per year, e.g., `RCP-2026-0001`)
- `membership_id INTEGER NOT NULL REFERENCES memberships(id)`
- `student_id INTEGER NOT NULL REFERENCES students(id)`
- `amount INTEGER NOT NULL CHECK(amount > 0)`
- `payment_method TEXT NOT NULL CHECK(payment_method IN ('cash','upi','card','bank_transfer','other'))`
- `reference_note TEXT NOT NULL DEFAULT ''`
- `paid_at TEXT NOT NULL` (ISO timestamp)
- `is_voided INTEGER NOT NULL DEFAULT 0`
- `void_reason TEXT NOT NULL DEFAULT ''`
- `voided_at TEXT`

---

## 4. Core Business Rules

### 4.1 Month-Based Renewal Math (`shared/dates.ts`)
- Quick presets in UI: `1`, `3`, `6` months, plus a numeric input accepting any integer `1`–`60`.
- **Smart default start date:**
  - When renewing an existing student, find their latest non-cancelled membership.
  - If `latest.end_date >= today`, default renewal `start_date = addDays(latest.end_date, 1)` (seamless extension with zero lost days).
  - Otherwise, default `start_date = today`.
  - Staff can override `start_date` manually.
- **Inclusive end date calculation:**
  - `end_date = subtractDays(addMonthsClamped(start_date, duration_months), 1)`
  - Example: `start_date = 2026-01-01`, `duration_months = 1` → `addMonthsClamped` = `2026-02-01` → `end_date = 2026-01-31`.
  - Example: `start_date = 2026-01-31`, `duration_months = 1` → `addMonthsClamped` = `2026-02-28` → `end_date = 2026-02-27`.
  - Example: `start_date = 2024-01-31`, `duration_months = 1` (leap year) → `2024-02-29` → `end_date = 2024-02-28`.
- **Fee auto-calculation:** `total_fee = shift.default_monthly_fee * duration_months` (editable by staff before saving).

### 4.2 Seat & Shift Overlap Detection (`shared/overlaps.ts`)
Two non-cancelled memberships on the **same `seat_id`** conflict if and only if:
1. Their date ranges overlap: `a.start_date <= b.end_date && b.start_date <= a.end_date`, **AND**
2. Their shift minute ranges overlap (expanding overnight shifts across `[start, end + 1440]` against both day offsets so overnight overlaps are detected accurately).

When a conflict occurs, the API returns HTTP `409 Conflict` with structured details: conflicting student name, seat number, shift name, and period (`start_date` to `end_date`).

### 4.3 Payments, Partial Balances & Voiding
- Recording a payment runs inside a single SQLite `BEGIN IMMEDIATE ... COMMIT` transaction:
  1. Re-reads membership and validates `not cancelled` and `0 < amount <= balance_due`.
  2. Generates next sequential receipt number `<prefix>-<YYYY>-<NNNN>`.
  3. Inserts into `payments`.
  4. Updates `memberships.amount_paid = amount_paid + amount`.
- Voiding a payment runs inside a single transaction:
  1. Validates payment exists and `is_voided === 0`.
  2. Sets `is_voided = 1`, `void_reason`, `voided_at`.
  3. Updates `memberships.amount_paid = max(0, amount_paid - payment.amount)`.
- Initial enrollment and renewal endpoints optionally accept `initial_payment` (`amount`, `payment_method`, `reference_note`) inside the **same transaction** as membership creation, so creating a membership + recording its first payment is atomic and immediately returns the receipt payload.

### 4.4 Phone-First Receipt & Reminder Delivery
- Whenever any payment succeeds (new admission, renewal with payment, or collecting a pending balance) and `auto_prompt_phone_receipt` is enabled:
  - The UI immediately opens the **Payment Done — Send Receipt to Phone** modal displaying:
    - Big green confirmation banner (`Payment Recorded: ₹1,500`)
    - Key summary: Student name, Seat & Shift, **Expiry Date** (prominently highlighted), Receipt #, Remaining Balance (if partial)
    - Live editable preview of the formatted message
    - Primary button: **Send on WhatsApp** (opens `https://wa.me/<normalizedPhone>?text=<encoded>`)
    - Secondary buttons: **Send SMS** (`sms:<phone>?body=<encoded>`), **Copy Message**, and **Done**
- **Template placeholders supported:**
  - `{{centreName}}`, `{{name}}`, `{{studentCode}}`, `{{seat}}`, `{{shift}}`, `{{startDate}}`, `{{endDate}}`, `{{durationMonths}}`, `{{receiptNumber}}`, `{{amountPaid}}`, `{{totalPaid}}`, `{{netFee}}`, `{{balanceDue}}`, `{{paymentMethod}}`
- **Phone normalization:** Strips spaces, dashes, and parentheses. If 10 digits with no country code, prepends `settings.country_code` (default `91`). If invalid/empty, buttons show a clear inline warning instead of opening a broken link.

---

## 5. REST API Surface

All endpoints return JSON and validate payloads with Zod. Errors use `{ error: string, details?: unknown }`.

- `GET /api/dashboard` — KPIs (today's collection, month's collection, active students, occupied/total seat-shift slots, pending dues total), `expiringSoon[]`, `overdue[]`, `pendingDues[]`.
- `GET /api/settings`, `PUT /api/settings` — Read/update centre settings and reminder templates.
- `GET /api/backup` — Streams a safe copy of `library.db` as a downloadable `.db` file.
- `GET /api/shifts`, `POST /api/shifts`, `PUT /api/shifts/:id`, `DELETE /api/shifts/:id` (soft-deactivates if referenced by memberships).
- `GET /api/seats`, `POST /api/seats`, `POST /api/seats/bulk`, `PUT /api/seats/:id` — Plus `GET /api/seats/matrix?date=YYYY-MM-DD` for visual availability grid.
- `GET /api/students?q=&status=`, `POST /api/students` (can create student + initial membership + optional initial payment atomically), `GET /api/students/:id`, `PUT /api/students/:id`.
- `POST /api/memberships/renew` — Creates a renewed membership (checking overlap) + optional initial payment atomically.
- `POST /api/memberships/check-availability` — Live overlap check before submitting enrollment/renewal.
- `POST /api/memberships/:id/cancel` — Cancels a membership (frees the seat/shift slot going forward).
- `GET /api/payments?from=&to=&method=&includeVoided=`, `POST /api/payments`, `POST /api/payments/:id/void`, `GET /api/payments/export.csv`.
- `GET /api/dues` — All non-cancelled memberships with `balance_due > 0`.

---

## 6. UI Screens

1. **Dashboard:** Summary cards (`Collected Today`, `This Month`, `Active Members`, `Pending Dues`), quick action buttons (`+ New Admission`, `Renew`, `Collect Payment`), plus actionable tables for **Expiring Soon**, **Overdue**, and **Pending Balance Dues** with one-click `Renew`, `Collect`, and `WhatsApp` buttons.
2. **Seats & Shifts Grid:** Interactive seat cards grouped by zone, showing all active shifts per seat color-coded as `Available`, `Occupied`, `Expiring Soon`, or `Overdue`. Clicking an available slot opens New Admission pre-filled with that seat+shift; clicking an occupied slot opens the student's quick actions (`Renew`, `Collect Balance`, `WhatsApp`, `View Profile`).
3. **Students:** Searchable directory (name, phone, code, seat number) with status filter. **Student Detail** view shows current dedicated seat & shift, renewal history chain, full payment ledger, and direct `Renew`, `Collect Balance`, `WhatsApp Reminder`, and `Edit` controls.
4. **Payments & Dues:** Two tabs:
   - *Payment Ledger:* Filter by date range, payment method, voided toggle; send phone receipt again, optional secondary Print button, void with reason, and **Export CSV**.
   - *Pending Dues:* All unpaid/partial memberships sorted by due/expiry date with one-click `Collect Balance` and `Send Due Reminder`.
5. **Settings:** Centre info, currency & country code, expiring-soon & grace period days, auto-prompt phone receipt toggle, Shift manager, Seat manager (including bulk range generator e.g. `1` to `60`), editable WhatsApp/SMS templates with live preview, and **Download Database Backup**.

---

## 7. Error Handling & Edge Cases

- **Seat+shift overlap:** Returns `409` with exact occupant name, shift, and dates; shown clearly inside the modal.
- **Overpayment:** Rejected with `400` and exact `balance_due`.
- **Month-end & leap years:** Clamped deterministically in `shared/dates.ts`.
- **Overnight shifts:** Handled seamlessly in `shared/overlaps.ts`.
- **Voided payments:** Preserved in DB for audit integrity; excluded from collection totals and CSV exports unless requested.
- **Database backup:** Uses SQLite's `VACUUM INTO` to a temp file before streaming so backups are always consistent even during active writes.

---

## 8. Verification & Testing Strategy

- **Unit tests (`shared/`):** Date/month renewal math (normal, Jan 31 clamping, leap year, multi-month 1/3/6/12), shift time overlap (adjacent non-overlapping, partial overlap, full-day vs morning, overnight), money formatting, phone normalization, and WhatsApp/SMS template rendering.
- **Integration tests (`server/`):** Full Express API + SQLite `:memory:`/`temp` DB tests covering:
  - Creating seats (bulk), shifts, students, and initial membership with partial payment
  - Rejecting overlapping seat+shift assignments (`409`) while allowing non-overlapping shifts on the same seat
  - Renewing for 1, 3, 6, and custom N months seamlessly extending `end_date + 1`
  - Recording partial installments, rejecting overpayment (`400`), voiding payment and restoring balance
  - Sequential receipt numbering and backup/CSV endpoints
- **Build & smoke verification:** Run `npm run build` (TypeScript + Vite) and verify the production server serves both API and SPA cleanly.
