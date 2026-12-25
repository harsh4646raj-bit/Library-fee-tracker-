# Self-Study Centre & Library Payment Tracking System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a single-centre, local/self-hosted web application for tracking student seats, non-overlapping shifts, month-based renewals (1, 3, 6, or custom N months), partial/installment payments, pending dues, and phone-first WhatsApp/SMS payment confirmation receipts with expiry dates.

**Architecture:** Single repository at `D:\Work\Library software` containing a `shared/` TypeScript domain module (dates, shift overlaps, money, message templates), a `server/` Express + Zod + built-in `node:sqlite` REST API that serves the built SPA in production, and a `client/` React + Vite + Tailwind CSS desk interface. All financial and seat-shift operations execute inside atomic SQLite transactions.

**Tech Stack:** Node.js v24 (`node:sqlite` `DatabaseSync`, built-in `node:test`), TypeScript, Express 5, Zod, React 19, Vite, Tailwind CSS v4, Lucide React.

**Spec:** `docs/superpowers/specs/2026-12-25-library-payment-tracker-design.md`

## Global Constraints

- Project root: `D:\Work\Library software`
- Node.js v24 built-in `node:sqlite` (`DatabaseSync`) — zero native C++ addon builds on Windows.
- Money stored strictly as integer minor units (e.g., paise for `₹ INR`, 100 paise = ₹1.00).
- Dates stored as local `YYYY-MM-DD` strings; timestamps as ISO-8601 UTC strings.
- Default currency `₹`, default country code `91`, default receipt prefix `RCP`.
- Phone-first payment receipts: recording any payment triggers `PhoneReceiptModal` immediately (when `auto_prompt_phone_receipt` is enabled) with prominent **expiry date**, **Send on WhatsApp** (`https://wa.me/...`), **Send SMS** (`sms:...`), and **Copy Message** actions.
- Payments are never hard-deleted — they are voided (`is_voided = 1`, `void_reason`, `voided_at`) to preserve audit trail.
- Seat+shift conflict prevention checks both **date-range overlap** and **shift-time overlap** (including overnight shifts where `end_minute <= start_minute`).

---

## File Structure

```text
D:\Work\Library software\
├── package.json
├── tsconfig.base.json
├── shared/
│   ├── types.ts
│   ├── dates.ts
│   ├── overlaps.ts
│   ├── money.ts
│   ├── messages.ts
│   └── index.ts
├── server/
│   ├── tsconfig.json
│   ├── src/
│   │   ├── db.ts
│   │   ├── services/libraryService.ts
│   │   ├── routes/
│   │   │   ├── settings.ts
│   │   │   ├── shifts.ts
│   │   │   ├── seats.ts
│   │   │   ├── students.ts
│   │   │   ├── memberships.ts
│   │   │   ├── payments.ts
│   │   │   └── dashboard.ts
│   │   ├── app.ts
│   │   └── index.ts
│   └── test/
│       ├── shared.test.ts
│       ├── service.test.ts
│       └── api.test.ts
├── client/
│   ├── index.html
│   ├── vite.config.ts
│   ├── tsconfig.json
│   └── src/
│       ├── main.tsx
│       ├── index.css
│       ├── api.ts
│       ├── App.tsx
│       ├── components/
│       │   ├── Modal.tsx
│       │   ├── PhoneReceiptModal.tsx
│       │   ├── RenewModal.tsx
│       │   ├── CollectPaymentModal.tsx
│       │   └── NewAdmissionModal.tsx
│       └── pages/
│           ├── Dashboard.tsx
│           ├── SeatsGrid.tsx
│           ├── Students.tsx
│           ├── StudentDetail.tsx
│           ├── Payments.tsx
│           └── Settings.tsx
└── data/ (created at runtime: library.db)
```

---

### Task 1: Project Scaffolding & Shared Domain Utilities

**Files:**
- Create: `package.json`
- Create: `tsconfig.base.json`
- Create: `server/tsconfig.json`
- Create: `shared/types.ts`
- Create: `shared/dates.ts`
- Create: `shared/overlaps.ts`
- Create: `shared/money.ts`
- Create: `shared/messages.ts`
- Create: `shared/index.ts`
- Test: `server/test/shared.test.ts`

**Interfaces:**
- Produces:
  - `todayLocalISO(): string`
  - `addDays(dateStr: string, days: number): string`
  - `addMonthsClamped(dateStr: string, months: number): string`
  - `computeMembershipEndDate(startDate: string, durationMonths: number): string`
  - `defaultRenewalStartDate(latestEndDate: string | null, today: string): string`
  - `formatDisplayDate(dateStr: string): string`
  - `dateRangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean`
  - `shiftTimesOverlap(aStartMin: number, aEndMin: number, bStartMin: number, bEndMin: number): boolean`
  - `minutesToTimeLabel(minutes: number): string`
  - `timeStringToMinutes(hhmm: string): number`
  - `toMinorUnits(majorAmount: number | string): number`
  - `fromMinorUnits(minorAmount: number): number`
  - `formatMoney(minorAmount: number, currencySymbol: string): string`
  - `normalizePhone(phone: string, defaultCountryCode?: string): string | null`
  - `renderTemplate(template: string, vars: Record<string, string | number>): string`
  - `buildWhatsAppUrl(phone: string, message: string, defaultCountryCode?: string): string | null`
  - `buildSmsUrl(phone: string, message: string): string | null`
  - All shared DTO interfaces in `shared/types.ts`.

- [ ] **Step 1: Initialize root `package.json`, `tsconfig.base.json`, `server/tsconfig.json` and install dependencies**

Root `package.json` uses ESM (`"type": "module"`), scripts:
- `dev`: runs server in watch mode (`tsx watch server/src/index.ts`) and Vite dev server (`vite --config client/vite.config.ts`) concurrently
- `build`: `npm run build:server && npm run build:client`
- `build:server`: `tsc -p server/tsconfig.json`
- `build:client`: `vite build --config client/vite.config.ts`
- `start`: `node dist/server/src/index.js`
- `test`: `node --import tsx --test server/test/*.test.ts`

Dependencies: `express`, `zod`, `lucide-react`, `react`, `react-dom`
DevDependencies: `@types/express`, `@types/node`, `@types/react`, `@types/react-dom`, `@tailwindcss/vite`, `@vitejs/plugin-react`, `concurrently`, `tailwindcss`, `tsx`, `typescript`, `vite`

- [ ] **Step 2: Write `shared/types.ts`, `shared/dates.ts`, `shared/overlaps.ts`, `shared/money.ts`, `shared/messages.ts`, and `shared/index.ts`**

Exact rules implemented:
- `computeMembershipEndDate(startDate, durationMonths)` = `addDays(addMonthsClamped(startDate, durationMonths), -1)`
- `addMonthsClamped` clamps day-of-month to the target month's last valid day (handles leap years like Feb 29).
- `shiftTimesOverlap` converts overnight shifts (`end <= start`) to `[start, end + 1440]` and checks intersection across `[-1440, 0, +1440]` day offsets.
- `normalizePhone` strips non-digits; if 10 digits, prepends `defaultCountryCode` (default `'91'`); returns `null` if fewer than 10 digits or more than 15 digits.

- [ ] **Step 3: Write `server/test/shared.test.ts` covering dates, overlaps, money, and message helpers**

Tests:
- `2026-01-01` + 1 month → end `2026-01-31`
- `2026-01-31` + 1 month → end `2026-02-27`
- `2024-01-31` + 1 month (leap year) → end `2024-02-28`
- `defaultRenewalStartDate`: active (`2026-12-30` vs today `2026-12-25`) → `2026-12-31`; expired (`2026-12-20`) → `2026-12-25`
- Adjacent shifts (06:00–12:00 & 12:00–18:00) do NOT overlap
- Full Day (06:00–22:00) overlaps Morning (06:00–12:00) and Evening (16:00–22:00)
- Overnight shift (22:00–06:00) overlaps Night-late (23:00–02:00) and does NOT overlap Day (06:00–22:00)
- `toMinorUnits` / `fromMinorUnits` / `formatMoney`
- `normalizePhone` (10-digit Indian, `+91 ...`, invalid short number)
- `renderTemplate` replaces placeholders cleanly; `buildWhatsAppUrl` encodes URL properly.

- [ ] **Step 4: Run tests to verify PASS**

Run: `npm test`
Expected: All tests in `server/test/shared.test.ts` PASS.

- [ ] **Step 5: Stage files (commit skipped if git author identity unset)**

---

### Task 2: SQLite Database Layer & Default Seed

**Files:**
- Create: `server/src/db.ts`

**Interfaces:**
- Produces:
  - `openDatabase(dbPath?: string): DatabaseSync` (creates parent dirs when file-backed, sets `journal_mode = WAL`, `foreign_keys = ON`, runs idempotent schema + default seed)
  - `backupDatabaseToFile(db: DatabaseSync, targetPath: string): void` (uses SQLite `VACUUM INTO` for a consistent live snapshot)
  - Default message templates exported as constants (`DEFAULT_TEMPLATES`).

- [ ] **Step 1: Implement `server/src/db.ts`**

Schema tables matching spec verbatim: `settings`, `shifts`, `seats`, `students`, `memberships`, `payments`, plus helpful indexes on `memberships(seat_id, cancelled, end_date)`, `memberships(student_id)`, `payments(membership_id)`, and `payments(paid_at)`.
Default seed (only when empty):
- `settings` row `id = 1` with clear phone-first WhatsApp receipt template including `{{expiry}}`/`{{endDate}}`, amount paid, remaining balance, seat, shift, and receipt number.
- 4 default shifts: `Morning` (06:00–12:00, ₹600), `Afternoon` (12:00–18:00, ₹600), `Evening` (16:00–22:00, ₹600), `Full Day` (06:00–22:00, ₹1000).

---

### Task 3: Transactional Core Services

**Files:**
- Create: `server/src/services/libraryService.ts`
- Test: `server/test/service.test.ts`

**Interfaces:**
- Produces: `LibraryService` class (constructed with `db: DatabaseSync`) with methods:
  - `getSettings(): Settings`
  - `updateSettings(input: Partial<Settings>): Settings`
  - `listShifts(includeInactive?: boolean): Shift[]`
  - `createShift(input): Shift`, `updateShift(id, input): Shift`, `deleteShift(id): { deleted: boolean; deactivated: boolean }`
  - `listSeats(includeInactive?: boolean): Seat[]`
  - `createSeat(input): Seat`, `bulkCreateSeats(input): { created: number; skipped: number; seats: Seat[] }`, `updateSeat(id, input): Seat`
  - `getSeatMatrix(date?: string): SeatMatrixResponse`
  - `checkAvailability(input): AvailabilityResult`
  - `createStudentWithAdmission(input): { student, membership, payment, receiptPayload }`
  - `listStudents(query?: string, status?: string): StudentSummary[]`
  - `getStudentDetail(id: number): StudentDetailResponse`
  - `updateStudent(id: number, input): Student`
  - `renewMembership(input): { membership, payment, receiptPayload }`
  - `cancelMembership(id: number): MembershipView`
  - `recordPayment(input): { payment, membership, receiptPayload }`
  - `voidPayment(id: number, reason: string): { payment, membership }`
  - `listPayments(filters): PaymentView[]`
  - `listPendingDues(today?: string): MembershipView[]`
  - `getDashboard(today?: string): DashboardResponse`
  - `buildReceiptPayload(paymentId: number): PhoneReceiptPayload`

- [ ] **Step 1: Write `server/test/service.test.ts` covering all business rules**

Tests:
- Bulk create seats (`1..5`) skips duplicates cleanly.
- Admitting student A on Seat 1 Morning (06:00–12:00) succeeds; admitting student B on Seat 1 Afternoon (12:00–18:00) succeeds; admitting student C on Seat 1 Full Day (06:00–22:00) fails with `ConflictError` detailing student A/B.
- Renewing an active student for `3` months seamlessly starts at `end_date + 1` and updates expiry date.
- Renewing with custom `N` (e.g. `4` months) computes `default_monthly_fee * 4`.
- Partial payment records balance due; follow-up payment clears it; overpayment throws `ValidationError`.
- Voiding a payment marks `is_voided = 1` and restores `balance_due` on the membership.
- Receipt payload includes exact `endDate`, `receiptNumber`, `amountPaid`, `balanceDue`, `whatsappUrl`, `smsUrl`, and `renderedMessage`.

- [ ] **Step 2: Run tests to verify they fail before implementation**

- [ ] **Step 3: Implement `server/src/services/libraryService.ts`**

All multi-step writes wrapped in `BEGIN IMMEDIATE ... COMMIT` with `ROLLBACK` on error. Custom typed errors (`ValidationError` -> 400, `NotFoundError` -> 404, `ConflictError` -> 409).

- [ ] **Step 4: Run `npm test` and verify PASS**

---

### Task 4: Express REST API Server

**Files:**
- Create: `server/src/routes/settings.ts`
- Create: `server/src/routes/shifts.ts`
- Create: `server/src/routes/seats.ts`
- Create: `server/src/routes/students.ts`
- Create: `server/src/routes/memberships.ts`
- Create: `server/src/routes/payments.ts`
- Create: `server/src/routes/dashboard.ts`
- Create: `server/src/app.ts`
- Create: `server/src/index.ts`
- Test: `server/test/api.test.ts`

**Interfaces:**
- Consumes: `LibraryService`
- Produces: Express app factory `createApp(db: DatabaseSync)` and HTTP server listener on `PORT` (default `3001`), serving `/api/*` and static SPA from `dist/client` when present.

- [ ] **Step 1: Implement route modules with Zod validation and centralized error handler**

Includes:
- `GET /api/backup` using `backupDatabaseToFile` to a temp file, streamed as attachment, cleaned up after response.
- `GET /api/payments/export.csv` exporting filtered non-voided (or all) payments with properly escaped CSV fields.

- [ ] **Step 2: Write `server/test/api.test.ts` spinning up `createApp(openDatabase(':memory:'))` on an ephemeral port**

Tests: full lifecycle — settings, shifts, bulk seats, admission, overlap `409`, renewal `201`, partial payment `201`, overpayment `400`, void payment `200`, dashboard summary, dues list, CSV export header/rows.

- [ ] **Step 3: Run `npm test` and verify PASS**

---

### Task 5: React Frontend Shell, API Client & Action Modals

**Files:**
- Create: `client/index.html`
- Create: `client/vite.config.ts`
- Create: `client/tsconfig.json`
- Create: `client/src/index.css`
- Create: `client/src/main.tsx`
- Create: `client/src/api.ts`
- Create: `client/src/components/Modal.tsx`
- Create: `client/src/components/PhoneReceiptModal.tsx`
- Create: `client/src/components/RenewModal.tsx`
- Create: `client/src/components/CollectPaymentModal.tsx`
- Create: `client/src/components/NewAdmissionModal.tsx`

- [ ] **Step 1: Configure Vite (`client/vite.config.ts` with proxy `/api` → `http://localhost:3001`, output `../dist/client`) and Tailwind v4**
- [ ] **Step 2: Write typed `client/src/api.ts` matching all backend endpoints**
- [ ] **Step 3: Build `Modal.tsx` and the 4 core workflow modals:**
  - `PhoneReceiptModal`: prominent green confirmation header, **Expiry Date** callout card, amount paid / balance due summary, editable live message preview, **Send on WhatsApp** primary button, **Send SMS**, **Copy Message**, and inline phone warning if missing/invalid.
  - `RenewModal`: quick `1 / 3 / 6` month pills + custom `N` month input, seat & shift selectors (defaulted to student's dedicated seat + shift), smart start-date preview, live computed **New Expiry Date**, live availability conflict warning, total fee / discount / payment mode (`Full`, `Partial`, `Unpaid`).
  - `CollectPaymentModal`: displays balance due, quick "Pay Full Balance" button, amount input, payment method (`Cash`, `UPI`, `Card`, `Bank Transfer`, `Other`), reference note.
  - `NewAdmissionModal`: student details + seat/shift + duration (`1 / 3 / 6` or custom `N`) + initial payment (`Full`, `Partial`, `Unpaid`).

---

### Task 6: Desk UI Pages & App Navigation

**Files:**
- Create: `client/src/App.tsx`
- Create: `client/src/pages/Dashboard.tsx`
- Create: `client/src/pages/SeatsGrid.tsx`
- Create: `client/src/pages/Students.tsx`
- Create: `client/src/pages/StudentDetail.tsx`
- Create: `client/src/pages/Payments.tsx`
- Create: `client/src/pages/Settings.tsx`

- [ ] **Step 1: Build clean sidebar/top navigation shell in `App.tsx` with global modals and toast feedback**
- [ ] **Step 2: Build `Dashboard.tsx`** — KPI cards (`Collected Today`, `This Month`, `Active Members`, `Pending Dues`), quick action buttons, and tables for `Expiring Soon`, `Overdue`, and `Pending Balance Dues` with one-click `Renew`, `Collect`, and `WhatsApp`.
- [ ] **Step 3: Build `SeatsGrid.tsx`** — Zone-grouped visual seat matrix showing every active shift slot per seat color-coded by status (`Available`, `Occupied`, `Expiring Soon`, `Overdue`). Clicking empty slot opens New Admission pre-filled with that seat & shift; clicking occupied slot opens quick actions (`Renew`, `Collect`, `WhatsApp`, `Profile`).
- [ ] **Step 4: Build `Students.tsx` & `StudentDetail.tsx`** — Searchable directory (name, phone, code, seat #) and detailed profile with renewal history chain, full payment ledger, void/resend phone receipt, and edit form.
- [ ] **Step 5: Build `Payments.tsx`** — Tabbed view: *Payment Ledger* (date filters, method filter, voided toggle, **Resend to Phone**, subtle secondary Print button, Void with reason, **Export CSV**) and *Pending Dues*.
- [ ] **Step 6: Build `Settings.tsx`** — Centre profile, currency, country code, expiring-soon & grace days, `auto_prompt_phone_receipt` toggle, Shift manager, Seat manager (with bulk range generator), editable WhatsApp/SMS templates with placeholder pills & live preview, and **Download DB Backup**.

---

### Task 7: End-to-End Build, Test & Smoke Verification

- [ ] **Step 1: Run `npm test` across all unit + integration suites**
- [ ] **Step 2: Run `npm run build` (TypeScript server + Vite client production build)**
- [ ] **Step 3: Start production server with a temporary verification DB and smoke-test `/api/dashboard` and SPA serving (`index.html`), then clean up temp DB**
- [ ] **Step 4: Present concise summary of how to run (`npm run dev` / `npm start`) and recommend setting `D:\Work\Library software` as the active workspace**
