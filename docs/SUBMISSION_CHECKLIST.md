# Shopify App Store submission checklist

Source of truth: https://shopify.dev/docs/apps/launch/shopify-app-store/app-store-requirements
Run the AI self-review any time: ask your agent `/shopify-app-store-review` (Shopify AI Toolkit).

## A. Done by today's base
- [x] Embedded app using Shopify managed installation + token exchange (template)
- [x] Mandatory compliance webhooks subscribed in `shopify.app.toml` and implemented (HMAC → 401 on invalid)
- [x] `app/uninstalled` + `app/scopes_update` handled idempotently
- [x] Re-install works and keeps data; `shop/redact` deletes everything
- [x] Minimal scopes (`read_products`, `write_draft_orders`)
- [x] Polaris web components UI

## B. Before you submit (blocking)
- [ ] **Protected customer data** declared/approved in Dev Dashboard (customer name/email/phone stored in quotes)
- [ ] **Billing** via Shopify App Pricing (managed) or Billing API – plans, trial, upgrade/downgrade, re-approval on reinstall (INT-006)
- [ ] App works end-to-end on a dev store: install → use → uninstall → reinstall (no errors, token obtained)
- [ ] Theme app extension / app embed (never edit merchant theme code) – INT-004/005
- [ ] Onboarding: first-run guidance telling the merchant how to enable the app embed / add the block
- [ ] Production hosting with valid HTTPS, production DB (managed MySQL/PostgreSQL), backups, error monitoring
- [ ] `EMAIL_DEV_OVERRIDE_TO` empty in production; SPF/DKIM configured
- [ ] Privacy policy URL, support email/URL, and data-retention statement (matches the lifecycle in AGENTS.md §3)
- [ ] Performance: Lighthouse impact acceptable (storefront extension, admin load)

## C. Listing content (Partner Dashboard → App → Distribution)
- [ ] App name (no "Shopify" misuse), icon 1200×1200, tagline, intro, 3–5 feature bullets, detailed description
- [ ] Screenshots (1600×900) and optional demo video of the real UI
- [ ] Pricing details matching the billing implementation
- [ ] Category/tags, supported languages, primary + secondary support contact
- [ ] **Test instructions + a short screencast** for reviewers (dev store URL, any credentials, how to see a quote end-to-end)

## D. Submit
1. Dev Dashboard → your app → Distribution → choose **Public distribution**
2. Complete listing + pricing, run pre-submission checks, **Submit for review**
3. Answer reviewer feedback quickly; common rejections: billing errors, broken reinstall, missing compliance webhooks, excessive scopes, poor onboarding.

> Reality check: review takes time and feedback rounds are normal. Today's goal is to be *structurally* compliant
> so the remaining work is features (MVP phase), billing, listing assets and testing.
