# RFQ – Request for Quote

RFQ is an embedded Shopify public app for merchants that want customers to request quotes for products and for merchants to manage, propose, and convert those quotes into Shopify draft orders.

The project uses React Router 7, Shopify Admin GraphQL, Polaris web components, Prisma, MySQL, and Nodemailer.

**Start here:** [Setup runbook](docs/SETUP.md)

## Development status

The application base is implemented:

- Embedded Shopify app with managed installation and session storage
- Admin home page and notification settings page
- Prisma/MySQL data model with initial migration
- Install/re-install shop lifecycle
- Idempotent app uninstall and scopes-update webhooks
- Mandatory GDPR compliance webhooks
- Shopify HMAC verification and webhook idempotency
- Central SMTP email delivery and email attempt logging
- Local MySQL and Mailpit Docker services
- CI for Prisma validation, type checking, linting, and build

Phase 1 quote workflows remain in development, including:

| Area | Planned features |
|---|---|
| Storefront | Theme app extension, app embed, request-quote button, quote form |
| Merchant admin | Quote list/detail pages, proposal editor, quote status and audit trail |
| Shopify commerce | Draft order creation and product/variant lookup |
| Email | Confirmation, merchant notification, proposal, accept/reject templates |
| Billing | Shopify managed pricing or Billing API |
| Submission | Production hosting, protected customer data approval, listing assets, and testing |

## Project structure

```text
app/
  routes/                 React Router routes
    app.*.tsx             Embedded merchant admin pages
    webhooks.*.tsx        Shopify webhook handlers
  services/*.server.ts    Business logic and database access
  db.server.ts            Shared Prisma client
  env.server.ts           Environment variable access
  shopify.server.ts       Shopify app configuration
docs/                     Setup, database, and submission documentation
extensions/               Theme app and future customer account extensions
prisma/
  schema.prisma           Source of truth for the database
  migrations/             Committed Prisma migrations
public/                   Static app assets
scripts/                  Local and operational scripts
shopify.app.toml          Scopes, API version, app URLs, and webhooks
docker-compose.yml        Local MySQL 8 and Mailpit services
```

Server-only modules must use the `*.server.ts` suffix. Admin routes authenticate with `authenticate.admin(request)`, webhook routes use `handleWebhook()`, and every tenant database query must filter by `shopId`.

## Quick start

Prerequisites:

- Node.js 22.12 or newer
- Docker
- Shopify CLI
- A Shopify Partner/Dev Dashboard account and development store

```bash
npm install
cp .env.example .env
npm run db:up
npm run db:migrate -- --name init
npm run config:link
npm run dev
```

The local services are:

- MySQL: `localhost:3306`
- Mailpit UI: `http://localhost:8025`
- MySQL database: `rfq_app`

See [docs/SETUP.md](docs/SETUP.md) for the full runbook, including install, reinstall, compliance, and webhook testing.

## Main commands

| Command | Purpose |
|---|---|
| `npm run dev` | Run the app against a Shopify development store |
| `npm run deploy` | Deploy `shopify.app.toml` configuration |
| `npm run db:up` / `npm run db:down` | Start/stop local MySQL and Mailpit |
| `npm run db:migrate -- --name <name>` | Create and apply a Prisma migration |
| `npm run db:deploy` | Apply migrations in a deployed environment |
| `npm run db:studio` | Open Prisma Studio |
| `npm run db:reset` | Reset the local database |
| `npm run typecheck` | Generate route types and run TypeScript |
| `npm run lint` | Run ESLint |
| `npm run build` | Create the production build |
| `npm run setup` | Generate Prisma and deploy migrations |

Before completing a change, run:

```bash
npm run typecheck
npm run lint
```

For a database change, also run `npx prisma validate`. CI additionally runs the build.

## Current Shopify configuration

The app configuration is maintained in [shopify.app.toml](shopify.app.toml):

- Embedded app with managed installation
- Quarterly Admin API version pinning
- `app/uninstalled`
- `app/scopes_update`
- `customers/data_request`
- `customers/redact`
- `shop/redact`

Additional Shopify scopes or webhooks must be added only in the change that first uses them, and must be reflected in `shopify.app.toml` and deployed through `npm run deploy`.

## Data and privacy lifecycle

The database source of truth is [prisma/schema.prisma](prisma/schema.prisma). Documentation and lifecycle details are in [docs/DATABASE.md](docs/DATABASE.md).

- Uninstall removes Shopify sessions, marks the shop as `UNINSTALLED`, and retains merchant and quote data.
- Re-install marks the shop `INSTALLED`, increments `reinstallCount`, and preserves existing settings and business data.
- `shop/redact` hard-deletes the shop and tenant data after Shopify's redaction period.
- `customers/redact` anonymizes customer quote fields and removes customer-related attachments and email records.
- `customers/data_request` prepares a JSON export and records compliance handling.
- Webhook and compliance audit tables intentionally have no shop foreign key so privacy evidence survives shop deletion.

All outgoing mail must go through `sendEmail()` in [app/services/email.server.ts](app/services/email.server.ts). `EMAIL_DEV_OVERRIDE_TO` redirects all mail in local/staging environments and must be empty in production.

## Documentation

| Document | Purpose |
|---|---|
| [AGENTS.md](AGENTS.md) | Repository rules for implementation and AI-assisted development |
| [docs/SETUP.md](docs/SETUP.md) | Local setup and install/reinstall/webhook testing |
| [docs/DATABASE.md](docs/DATABASE.md) | Tables, relationships, indexes, and data lifecycle |
| [docs/SUBMISSION_CHECKLIST.md](docs/SUBMISSION_CHECKLIST.md) | App Store readiness and submission checklist |

## Delivery checklist

For each feature:

1. Confirm the feature ID and scope in the development tracker.
2. Add or update the Prisma migration when the database changes.
3. Keep server logic in `*.server.ts` and routes thin.
4. Use Admin GraphQL for Shopify data and Polaris web components for admin UI.
5. Validate Shopify GraphQL and Polaris code with the Shopify AI Toolkit.
6. Enforce `shopId` filtering for tenant data.
7. Run Prisma validation, type checking, linting, and tests/build.
8. Reference the feature ID in the PR or commit.
