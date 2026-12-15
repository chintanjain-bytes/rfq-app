# Database design

MySQL 8 (utf8mb4) via Prisma. Source of truth: `prisma/schema.prisma`.
Phase 1 tables only – later phases add tables by migration (messages, form builder, rules, customer groups, reports).

```mermaid
erDiagram
  Shop ||--o| ShopSettings : has
  Shop ||--o{ Subscription : bills
  Shop ||--o{ QuoteRequest : owns
  Shop ||--o{ EmailLog : sends
  QuoteRequest ||--|{ QuoteItem : contains
  QuoteRequest ||--o{ QuoteAttachment : has
  QuoteRequest ||--o{ QuoteActivity : audit
  Session }o..o| Shop : "same shop domain (no FK)"
```

| Table | Purpose | Lifecycle |
|---|---|---|
| `sessions` | Shopify access tokens (required by session-storage adapter) | deleted on `app/uninstalled` |
| `shops` | tenant root, one row per store, install state | kept on uninstall, deleted on `shop/redact` |
| `shop_settings` | notification email, quote numbering, expiry, messages | cascade with shop |
| `subscriptions` | mirror of Shopify billing state (INT-006) | cascade with shop |
| `quote_requests` | the RFQ (customer snapshot, totals, status, draft order link) | cascade; PII anonymised on `customers/redact` |
| `quote_items` | line items: product, variant, qty, requested/quoted price | cascade |
| `quote_attachments` | uploaded files (metadata + storage key) | cascade; deleted on customer redact |
| `quote_activities` | audit trail (status changes, proposals) | cascade |
| `email_logs` | every outgoing email attempt | cascade; customer rows deleted on redact |
| `webhook_events` | idempotency + audit of webhook deliveries | **no FK**, survives redact (ids only) |
| `compliance_requests` | proof we handled privacy requests (30-day SLA) | **no FK**, survives redact (ids only) |

## Quote status flow
`SUBMITTED → IN_REVIEW → PROPOSED → ACCEPTED → ORDERED` &nbsp;·&nbsp; side exits: `REJECTED`, `EXPIRED`, `CANCELLED`

## Design decisions
- **Multi-tenant by `shopId`** on every tenant table; all queries filter by it.
- **Shopify IDs are strings**; money is `Decimal(12,2)`.
- **Uninstall ≠ delete.** Data is kept until Shopify's `shop/redact` (48h later) so a quick re-install loses nothing.
- **`accessToken` on `quote_requests`** gives guests a private link to view/accept their quote without a login (RFQ-009/011/013).
- **Compliance + webhook tables have no FK to `shops`** so the evidence outlives the data they describe.
- Deliberately **not yet modelled** (Phase 2+): messages (RFQ-012), form builder (045–053), RFQ rules (033–044), customer groups (078), analytics snapshots.
