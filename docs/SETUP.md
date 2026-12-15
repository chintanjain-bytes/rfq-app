# Setup runbook – RFQ Shopify public app (≈ 2 hours)

Goal for today: **app base + database + install/uninstall (and compliance) webhooks + submission-ready process.**

## Prerequisites
- Node.js ≥ 22.12, Docker Desktop, Git
- Shopify Partner / Dev Dashboard account: https://dev.shopify.com/dashboard
- A **development store** (Dev Dashboard → Stores → Create dev store)
- Shopify CLI: `npm install -g @shopify/cli@latest`
- Shopify AI Toolkit / Dev MCP in your editor (this repo already ships `.mcp.json` for `@shopify/dev-mcp`)

## Time plan
| Min | Step | Done when |
|---|---|---|
| 0–10 | Install deps, copy `.env`, start MySQL + Mailpit | `docker ps` shows `rfq-mysql` healthy |
| 10–25 | Create DB schema (first migration) | tables visible in `npm run db:studio` |
| 25–45 | Create the app in Dev Dashboard and link it | `shopify.app.toml` has a `client_id` |
| 45–70 | `npm run dev`, install on dev store | Home page loads, `shops` row exists |
| 70–95 | Test uninstall → reinstall → redact flows | all webhook events `PROCESSED` |
| 95–110 | Test email (Settings → Send test email) | mail arrives in Mailpit and at the dev address |
| 110–120 | Run self-review + fill submission checklist gaps | `docs/SUBMISSION_CHECKLIST.md` updated |

## 1. Install and start local services
```bash
npm install
cp .env.example .env
npm run db:up                         # MySQL 8 on :3306 and Mailpit (UI http://localhost:8025)
npm run db:migrate -- --name init     # creates prisma/migrations/… and all tables
npm run db:studio                     # optional: browse tables
```
`DATABASE_URL` is `mysql://rfq:rfq_local_pw@localhost:3306/rfq_app` (matches docker-compose.yml).

## 2. Create + link the app
```bash
npm run config:link
```
Choose/create the app in your Dev Dashboard. The CLI writes `client_id`, `application_url` and redirect URLs into
`shopify.app.toml`. Then push the config (scopes + webhook subscriptions):
```bash
npm run deploy
```

## 3. Run and install on a dev store
```bash
npm run dev       # starts a tunnel, injects SHOPIFY_API_KEY/SECRET/SCOPES/SHOPIFY_APP_URL
```
Press `p` to open the preview, pick your dev store and install. Verify:
- Home page shows **App installed** and your store name/plan
- `shops` has one row (`status = INSTALLED`), `shop_settings` has one row, `sessions` has the token

## 4. Test the lifecycle
1. **Uninstall:** Dev store admin → Settings → Apps → uninstall.
   Expect: `webhook_events` row `app/uninstalled` = `PROCESSED`, `sessions` empty, `shops.status = UNINSTALLED`, quote data untouched.
2. **Re-install:** install again. Expect `status = INSTALLED`, `reinstallCount = 1`, same `shop_settings` row.
3. **Compliance webhooks** – trigger from the CLI (run `shopify app webhook trigger --help` for the exact flags of your CLI version):
   ```bash
   shopify app webhook trigger --topic customers/data_request
   shopify app webhook trigger --topic customers/redact
   shopify app webhook trigger --topic shop/redact
   ```
   Expect rows in `compliance_requests` with `status = COMPLETED`.
   ⚠ `shop/redact` really deletes the shop's data (unless it is currently INSTALLED – then it is skipped on purpose). Use a throwaway store.
4. **Bad signature:** `curl -X POST http://localhost:<port>/webhooks/shop/redact -d '{}'` → must return **401**.
5. **Duplicate delivery:** replay the same webhook id → second call returns 200 and does nothing.

## 5. Email
- Local: Mailpit catches everything → http://localhost:8025
- `EMAIL_DEV_OVERRIDE_TO=Chintan.jain@magnetoitsolutions.com` redirects **all** mail to that address (original recipient is added to the subject). For real delivery to that inbox set real SMTP credentials (`SMTP_HOST/PORT/USER/PASS`) – with Mailpit the message only appears in the Mailpit UI.
- Production: empty `EMAIL_DEV_OVERRIDE_TO`, use a transactional provider (Postmark / SES / SendGrid), set SPF/DKIM for your sending domain.

## 6. Scripts
| Command | Purpose |
|---|---|
| `npm run dev` | run app against dev store |
| `npm run deploy` | push `shopify.app.toml` (scopes/webhooks) to Shopify |
| `npm run db:migrate -- --name x` | create + apply a migration |
| `npm run db:deploy` | apply migrations (staging/prod) |
| `npm run typecheck` / `npm run lint` | quality gates |

## Next (after today)
Theme app extension + app embed (INT-004/005) → request-quote button & form (RFQ-001, 007) → merchant quote list (RFQ-017) →
manual quotation + emails (RFQ-019, 055–057) → billing (INT-006) → draft orders (RFQ-030).
