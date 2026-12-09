# Project scripts

Reset, seed, validation, and demo-support scripts belong here. Paid Vapi
calls require human approval and must follow `docs/budget.md`.

- `db-local.mjs` (`npm run db:local`): local Postgres 17 for development without Docker. Never run it on the host server.
- `repair-db.mjs` (`node scripts/repair-db.mjs`): one-off repair for a database where migration 0007 was skipped (its journal `when` is older than 0006) or cannot apply. Back up first. Reads `DATABASE_URL` from the shell, then `.env.local`, then `.env`. Never run it on port 5433 without a human saying so.
