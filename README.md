# Library Fee Desk — Single-Centre Payment Tracker

A local/self-hosted web application for self-study centres and reading libraries to manage **numbered seats, non-overlapping shifts, month-based renewals, partial/installment payments, pending dues, and instant WhatsApp/SMS receipts**.

---

## Features

- **Seats & Shifts Grid:** Visual matrix of seats color-coded for **Available**, **Occupied**, **Expiring Soon**, and **Recently Expired**. Supports multiple non-overlapping shifts sharing the same physical seat (e.g., `Morning + Afternoon` or `Morning + Evening`).
- **Multi-Shift Combined Checkout:** Select 1 or more non-overlapping shifts during **New Admission** or **Renew** with automatic combined fee calculation and a single phone receipt.
- **Month-Based Renewals:** Quick presets (**1, 3, 6, 12 months**) or any custom integer `N` months with exact calendar month-end clamping and seamless renewal chaining.
- **Partial Payments & Synced Dues:** Record full, partial, or pay-later memberships. Remaining balances sync consistently across **Dashboard**, **Payments & Dues**, **Students**, and **Student Detail** (including balances left mid-month; voided/cancelled future advance periods are automatically excluded).
- **Phone-First Receipts & Reminders:** Immediately after recording a payment, opens a **Payment Done — Send Receipt to Phone** popup with the **Expiry Date** highlighted and one-click **WhatsApp (`wa.me`)**, **SMS (`sms:`)**, and **Copy** actions.
- **Student Lifecycle Controls:** Digits-only Phone & Aadhaar validation, **Mark Left / Reactivate**, per-shift **Release Seat**, and **Delete Profile** with confirmation warning.
- **Bulk Seat Manager:** Generate or remove ranges of seats (occupied seats are safely skipped).
- **Installable PWA & Optional Admin PIN:** Add to Home Screen on Android/iPhone, optional 4–12 digit **Admin PIN Lock** in Settings, CSV export, and one-click SQLite database backup.

---

## Tech Stack

- **Backend:** Node.js v24, Express 5, TypeScript, Zod, built-in `node:sqlite` (`DatabaseSync` — zero native builds on Windows)
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **Shared:** Pure TypeScript domain helpers for calendar math, shift overlap detection, minor-unit money (`paise`), and message templates

---

## Quick Start

```powershell
# 1. Install dependencies
npm install

# 2. Build server & client
npm run build

# 3. Start the server
npm start
```

Open **http://localhost:3001** in your browser. Start by going to **Settings → Seat Manager** to generate your seats (e.g., `1` to `60`).

On Windows, you can also double-click **`Start Library.bat`** — it prints both your PC link and your local Wi-Fi link for accessing the app from your phone.

---

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Run backend (watch mode) and Vite dev server concurrently |
| `npm run build` | Compile TypeScript server and Vite production client |
| `npm start` | Start production server (`http://localhost:3001`) |
| `npm test` | Run unit, service, and API integration tests |

---

## Data & Backups

All data is stored locally in `data/library.db` (ignored by Git). Use **Settings → Download DB Backup** regularly to save a safe copy.
