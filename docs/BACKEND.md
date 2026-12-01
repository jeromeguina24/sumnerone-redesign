# Backend: forms, routing and admin dashboard

The site runs on **Cloudflare Workers**. One Worker serves the static site from `public/` and handles `/api/*`.

| Piece | Where | What it does |
| --- | --- | --- |
| Contact form | `public/index.html` (`#contact`) | Every "Talk to someone" button lands here. Captures the page, the button clicked and the visitor's Start Here answer. |
| Customer Center | `public/index.html` (`#customer-center`, `#service-requests`, `#order-supplies`, `#meter-reads`) | Service requests, supply orders, meter reads. |
| Form script | `public/assets/forms.js` | Validation, Turnstile spam check, submit, success and error states. |
| API | `src/` | Validates, rate-limits (5 per IP per 10 minutes), stores to D1, routes, sends emails. |
| Routing | `src/routing.ts` + `routing_rules` table | The most specific matching rule wins (form type, solution, ZIP prefix). No match → default inbox. |
| Escalation | `src/escalate.ts`, hourly cron | Anything still "new" after 24 weekday hours emails `ESCALATION_EMAIL` once. Meter reads are skipped. |
| Admin dashboard | `public/admin/` + `src/admin.ts` | List, filter, search, assign, change status, add notes, export CSV, manage routing rules. |
| Database | `migrations/` (Cloudflare D1, SQLite) | `submissions`, `notes` (activity log), `routing_rules`. |

## API

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/config` | Public Turnstile site key |
| POST | `/api/submissions` | JSON body; `type` = `contact`, `service`, `supplies` or `meter` |
| GET | `/api/admin/me` | Signed-in staff email |
| GET | `/api/admin/submissions?status=&type=&q=&limit=&offset=` | List |
| GET / PATCH | `/api/admin/submissions/:id` | Detail; update `status` and/or `assignee` |
| POST | `/api/admin/submissions/:id/notes` | Add a note |
| GET | `/api/admin/export.csv` | Same filters as the list |
| GET / POST | `/api/admin/rules`, DELETE `/api/admin/rules/:id` | Routing rules |

Admin write requests must send `Content-Type: application/json`, which blocks cross-site form posts.

## Run it locally

```sh
npm install
cp .dev.vars.example .dev.vars          # test keys; emails print to the terminal
npm run db:migrate:local
npx wrangler d1 execute sumnerone-forms --local --file scripts/seed-local.sql   # optional example rules
npm run dev                             # http://localhost:8787 and http://localhost:8787/admin/
```

Turnstile's test keys always pass, so forms submit locally without a real challenge.
To fire the escalation job by hand: `npx wrangler dev --test-scheduled`, then open `http://localhost:8787/__scheduled?cron=0+*+*+*+*`.

Checks: `npm run typecheck` and `npm test`.

## Deploy to production

1. **Cloudflare account.** Sign up (the free plan is enough), then `npx wrangler login`.
2. **Database.** `npx wrangler d1 create sumnerone-forms`, paste the printed `database_id` into `wrangler.jsonc`, then `npm run db:migrate:remote`.
3. **Turnstile.** In the dashboard, create a Turnstile widget for the site's domain. Put the site key in `TURNSTILE_SITE_KEY` (wrangler.jsonc) and run `npx wrangler secret put TURNSTILE_SECRET_KEY`.
4. **Email.** Create a [Resend](https://resend.com) account, verify the sending domain, set `EMAIL_FROM`, and run `npx wrangler secret put RESEND_API_KEY`.
   To use Microsoft 365 instead, replace the `fetch` in `src/email.ts` with a Microsoft Graph `sendMail` call.
5. **Other settings** in `wrangler.jsonc` `vars`: `SITE_URL`, `DEFAULT_ASSIGNEE_EMAIL`, `DEFAULT_BRANCH`, `ESCALATION_EMAIL`.
   Then run `npx wrangler secret put IP_HASH_SALT` with any long random string.
6. **Protect the admin.** In Cloudflare Zero Trust → Access → Applications, add a self-hosted app covering
   `<domain>/admin` and `<domain>/api/admin`, with a policy allowing staff emails (or your Microsoft 365 identity provider).
   Copy the team domain (`https://<team>.cloudflareaccess.com`) into `ACCESS_TEAM_DOMAIN` and the app's AUD tag into `ACCESS_AUD`.
   The Worker verifies Access's signed token on every admin API call and refuses everything if these are empty.
7. **Deploy.** `npm run deploy`. Then add the custom domain under the Worker's Settings → Domains & Routes (needs DNS on Cloudflare).
8. **Routing rules.** Open `/admin/` → Routing rules and add the real branches and reps.

## Automatic deploys from GitHub

[.github/workflows/deploy.yml](../.github/workflows/deploy.yml) runs the typecheck and tests on every push and pull request.
On a push to `main` it then applies new database migrations and deploys. A failed test means no deploy.

One-time setup (after steps 1–2 above, so the real `database_id` is committed):

1. **API token.** Cloudflare dashboard → My Profile → API Tokens → Create Token → "Edit Cloudflare Workers" template.
   Add the permission **Account · D1 · Edit**, limit it to the SumnerOne account, and create it.
2. **Account ID.** Shown on the Workers & Pages overview page.
3. **GitHub secrets.** Repository → Settings → Secrets and variables → Actions → New repository secret:
   `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
4. **Optional approval gate.** Repository → Settings → Environments → `production` → Required reviewers.
   Deploys then wait for a named person to click Approve.

Secrets set with `wrangler secret put` (Turnstile, Resend, salt) live in Cloudflare and survive every deploy.
To roll back, revert the commit on `main`, or use the Worker's Deployments tab in the Cloudflare dashboard.

**Never set `DEV_ADMIN_EMAIL` in production.** It only works on localhost anyway, but it belongs in `.dev.vars` alone.

## Before launch

- Publish the Privacy and Terms pages (the forms link to `#privacy`).
- Replace the example addresses in `wrangler.jsonc`.
- Decide how long to keep submissions, and who can see the admin.
