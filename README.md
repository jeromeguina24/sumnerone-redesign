# sumnerone-redesign
Redesigning the entire SumnerOne website

- `public/`: the site (`index.html`) and the staff admin dashboard (`admin/`)
- `src/`: Cloudflare Worker that handles forms, routing, notifications and the admin API
- `migrations/`: database schema (Cloudflare D1)

Quick start: `npm install`, `cp .dev.vars.example .dev.vars`, `npm run db:migrate:local`, `npm run dev`, then open http://localhost:8787.

Setup, deployment and API details: [docs/BACKEND.md](docs/BACKEND.md).
