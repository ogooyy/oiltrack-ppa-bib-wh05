# OILTRACK — Oil Stock & Transaction Management System

PT Putra Perkasa Abadi · Jobsite Borneo Indobara (BIB) · SCM · Warehouse WH05

Next.js (App Router) + TypeScript + Tailwind · Supabase (Postgres, Auth, Realtime, private Storage) · Vercel.

- `supabase/migrations/` — schema, ledger, posting functions, RLS (source of truth for business rules)
- `tests/db/` — acceptance tests (TC1–TC10) against a local Postgres: `npm run test:db`
- `src/app/(app)/` — application pages; `src/lib/server/` — server-only helpers (reports, export, PDF)

See `docs/ADMIN_GUIDE.md` and `docs/USER_GUIDE.md`.
