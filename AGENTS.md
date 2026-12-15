# RFQ – Shopify public app (Request for Quote)

Embedded Shopify **public app** (App Store distribution). Stack: React Router 7 (Shopify template) · TypeScript ·
Polaris **web components** (`<s-*>`) · Prisma + MySQL · Nodemailer (SMTP) · Shopify Admin **GraphQL** API.
Feature scope and phases live in `Shopify_RFQ_Feature_Development_Tracker.xlsx` (Phase 1 = MVP).

> Humans and AI agents both follow this file. If a rule here conflicts with a quick fix, the rule wins.

## 0. How to work (agents)
1. **Use the Shopify MCP / AI Toolkit before writing any Shopify code.** `.mcp.json` registers `@shopify/dev-mcp`.
   Search the docs, introspect the GraphQL schema, and **validate every GraphQL query and every Polaris component snippet** with the MCP validators before committing. Do not rely on memory – APIs, scopes and component props change (e.g. `<s-text>` has `type`/`color`, not `fontWeight`).
2. Check the tracker (Feature ID, e.g. `RFQ-017`) – reference it in commits/PRs: `feat(RFQ-017): quote list page`.
3. Run `npm run typecheck && npm run lint` before declaring anything done.

## 1. Project structure (where things go)
```
app/
  routes/                 React Router file routes only – thin: authenticate → call service → render
    app.*.tsx             embedded admin pages (Polaris web components)
    webhooks.*.tsx        one route per webhook topic, always wrapped with handleWebhook()
    proxy.*.tsx           (later) app-proxy endpoints for the storefront
  services/*.server.ts    ALL business logic + DB access. Server-only (.server.ts suffix is mandatory)
  shopify.server.ts       the ONLY place shopifyApp() is configured
  db.server.ts            the ONLY PrismaClient instance
  env.server.ts           the ONLY place process.env is read
extensions/               theme app extension (RFQ button / app embed), later customer-account UI
prisma/schema.prisma      single source of truth for the DB; every change = a migration
docs/                     SETUP.md · DATABASE.md · SUBMISSION_CHECKLIST.md
```

## 2. Shopify platform rules (App Store requirements)
- **Config as code:** scopes, webhooks, URLs live in `shopify.app.toml`; ship with `npm run deploy`. Use **Shopify managed installation** (no custom OAuth redirects).
- **Auth:** only `authenticate.admin(request)` (token exchange) in admin routes; `authenticate.webhook(request)` for webhooks; `authenticate.public.appProxy` for proxy routes. Never roll your own session/JWT/HMAC code.
- **Admin API = GraphQL only** (REST Admin is legacy). Pin the API version in one place (`shopify.server.ts` + toml; bump quarterly). Tag queries with `#graphql`, paginate with cursors, request only fields you use, handle `userErrors` and throttling.
- **Least-privilege scopes.** Add a scope only in the same PR that uses it. Customer data (`read_customers`, customer fields on draft orders) needs *protected customer data* approval – request it in the Dev Dashboard before submission.
- **UI = Polaris web components** (`<s-page>`, `<s-section>`, `<s-stack>`, `<s-button>` …) inside App Bridge. No custom CSS frameworks, no other component libraries, no inline styling hacks. Use `heading=` on `s-page`/`s-section`; icon-only buttons need `accessibilityLabel`. Navigate with `<s-link href>` / `s-app-nav` – never `<a>` to internal admin pages.
- **Mandatory webhooks** (`customers/data_request`, `customers/redact`, `shop/redact`) must always exist, verify HMAC (401 on bad signature) and return 200. They are never removed.
- **Billing:** Shopify App Pricing (managed) or Billing API only. No off-platform billing, no external payment links.
- **Performance:** admin pages must render fast (Lighthouse impact is reviewed). Storefront code lives in the theme app extension, keep JS small, no render-blocking scripts, no theme file edits.

## 3. Webhook rules
- One topic = one route file = one subscription in `shopify.app.toml` (`# Handled by:` comment on each).
- Every handler is `handleWebhook(request, async (webhook, meta) => {...})` → HMAC check, idempotency (`X-Shopify-Webhook-Id`), audit row in `webhook_events`, 200/500.
- Handlers must be **idempotent** and **order-tolerant** (events can repeat, arrive late or out of order – see `markShopUninstalled`).
- Respond fast. Anything slow (PDFs, CRM sync, bulk work) goes to a job queue later – never inline.
- Never store webhook payloads wholesale (PII). Store ids/metadata only.

### Install / uninstall data lifecycle (decided)
| Event | What we do |
|---|---|
| Install / first load (`afterAuth`) | upsert `Shop` (INSTALLED) + `ShopSettings`; fetch shop name/plan/currency |
| Re-install | same upsert → status INSTALLED, `reinstallCount++`, **all previous data is still there** |
| `app/uninstalled` | delete `sessions`, `Shop.status = UNINSTALLED`, `uninstalledAt`; **keep business data** (merchant may come back within 48h) |
| `shop/redact` (+48h) | **hard delete** the shop → cascade removes settings, quotes, items, attachments, activity, email logs |
| `customers/redact` | anonymise that customer's quotes, delete their attachments + email logs |
| `customers/data_request` | email JSON export to the merchant, log in `compliance_requests` |

## 4. Database rules (Prisma + MySQL)
- Every tenant table has `shopId` + `onDelete: Cascade` from `Shop`. **Every query filters by `shopId`** – no exception (multi-tenant isolation is a review blocker).
- Schema changes only through `npx prisma migrate dev --name <what>`; commit the generated migration. Never edit applied migrations, never `db push` outside a throwaway DB.
- Shopify ids → `String`. Money → `Decimal(12,2)`. Timestamps UTC. No PII in `QuoteActivity.metadata`, logs, or error messages.
- No raw SQL unless Prisma cannot express it; keep SQL portable (MySQL ↔ PostgreSQL).
- Add indexes for each new list/filter query in the same PR.

## 5. Email rules
- All mail goes through `services/email.server.ts → sendEmail()` (logs every attempt to `email_logs`, never throws).
- Local/staging: `EMAIL_DEV_OVERRIDE_TO` redirects **every** email to the dev address. Must be empty in production.
- SMTP credentials only via env. Templates are plain functions returning `{subject, html, text}` in `services/emails/` (add when RFQ emails start).

## 6. Code standards
- TypeScript `strict`. No `any` – type webhook payloads explicitly and validate at the boundary.
- Server code in `*.server.ts`; never import it from components. Validate all form/loader input on the server (email, length, enums).
- Errors: services throw, routes decide the response. Never swallow errors silently; never `console.log` secrets/tokens/PII.
- Secrets only in env (`.env` is git-ignored). `.env.example` is updated with every new variable.
- Small PRs, one feature ID each; CI (typecheck, lint, prisma validate, build) must be green.

## 7. Definition of done (per feature)
Works on a dev store · reinstall-safe · multi-tenant safe (`shopId`) · typecheck + lint pass · schema migration committed ·
Polaris components validated via MCP · tracker row set to *In Review*.
