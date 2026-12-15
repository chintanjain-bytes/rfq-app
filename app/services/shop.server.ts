import type { Session } from "@shopify/shopify-api";
import db from "../db.server";

const DEFAULT_SUCCESS_MESSAGE =
  "Thanks! We received your request and will get back to you shortly.";

// Minimal shape of the `admin` client we use (avoids coupling to the library's internal types).
type AdminClient = {
  graphql: (query: string, options?: { variables?: Record<string, unknown> }) => Promise<Response>;
};

const SHOP_QUERY = `#graphql
  query RfqShopInfo {
    shop {
      id
      name
      email
      myshopifyDomain
      currencyCode
      ianaTimezone
      plan {
        displayName
        partnerDevelopment
      }
    }
  }`;

/**
 * Called from `hooks.afterAuth` (see shopify.server.ts) after a successful install / re-install.
 * Idempotent: safe to run on every token exchange.
 *  - first install   → creates Shop + ShopSettings
 *  - re-install      → flips status back to INSTALLED, keeps all retained data
 *  - already active  → no-op (no API call) unless scopes changed
 */
export async function onShopAuthenticated(session: Session, admin: AdminClient) {
  const shopDomain = session.shop;
  const existing = await db.shop.findUnique({ where: { shopDomain } });

  if (existing && existing.status === "INSTALLED" && existing.grantedScopes === (session.scope ?? null)) {
    return existing;
  }

  const info = await fetchShopInfo(admin);
  const isReinstall = existing?.status === "UNINSTALLED";

  const data = {
    shopifyShopId: info?.id ?? existing?.shopifyShopId ?? null,
    name: info?.name ?? existing?.name ?? null,
    email: info?.email ?? existing?.email ?? null,
    planName: info?.plan?.displayName ?? existing?.planName ?? null,
    isDevelopmentShop: info?.plan?.partnerDevelopment ?? existing?.isDevelopmentShop ?? false,
    currencyCode: info?.currencyCode ?? existing?.currencyCode ?? null,
    ianaTimezone: info?.ianaTimezone ?? existing?.ianaTimezone ?? null,
    grantedScopes: session.scope ?? null,
    status: "INSTALLED" as const,
    uninstalledAt: null,
  };

  const shop = await db.shop.upsert({
    where: { shopDomain },
    create: { shopDomain, ...data },
    update: {
      ...data,
      ...(isReinstall ? { installedAt: new Date(), reinstallCount: { increment: 1 } } : {}),
    },
  });

  // Settings row is created once and survives uninstall/reinstall.
  await db.shopSettings.upsert({
    where: { shopId: shop.id },
    create: {
      shopId: shop.id,
      notificationEmail: shop.email,
      successMessage: DEFAULT_SUCCESS_MESSAGE,
    },
    update: {},
  });

  return shop;
}

async function fetchShopInfo(admin: AdminClient) {
  try {
    const response = await admin.graphql(SHOP_QUERY);
    const json = (await response.json()) as {
      data?: {
        shop?: {
          id: string;
          name: string;
          email: string;
          currencyCode: string;
          ianaTimezone: string;
          plan?: { displayName: string; partnerDevelopment: boolean };
        };
      };
    };
    return json.data?.shop ?? null;
  } catch (error) {
    // Never block installation because the shop-info call failed – we can backfill later.
    console.error("[shop] failed to fetch shop info", error);
    return null;
  }
}

/**
 * app/uninstalled: stop serving the shop, revoke our sessions, KEEP business data.
 * Data is hard-deleted by `redactShop` when Shopify sends shop/redact (48h later).
 */
export async function markShopUninstalled(shopDomain: string, triggeredAt: Date | null) {
  const shop = await db.shop.findUnique({ where: { shopDomain } });

  // Out-of-order protection: if the merchant already re-installed AFTER this event fired, ignore it.
  if (shop && triggeredAt && triggeredAt < shop.installedAt) {
    return { skipped: true as const };
  }

  await db.session.deleteMany({ where: { shop: shopDomain } });

  await db.shop.upsert({
    where: { shopDomain },
    create: {
      shopDomain,
      status: "UNINSTALLED",
      uninstalledAt: new Date(),
      isDevelopmentShop: true,
    },
    update: {
      status: "UNINSTALLED",
      uninstalledAt: new Date(),
    },
  });

  const updatedShop = await db.shop.findUnique({ where: { shopDomain } });
  if (updatedShop) {
    await db.shopSettings.upsert({
      where: { shopId: updatedShop.id },
      create: {
        shopId: updatedShop.id,
        successMessage: "Thanks! We received your request and will get back to you shortly.",
      },
      update: {},
    });
  }

  return { skipped: false as const };
}

/** shop/redact: erase EVERYTHING we hold for this shop. Cascades to settings, quotes, items, emails, … */
export async function redactShop(shopDomain: string) {
  await db.session.deleteMany({ where: { shop: shopDomain } });
  const shop = await db.shop.findUnique({ where: { shopDomain } });
  if (!shop) return { deleted: false as const };

  // Safety: never purge a store that has re-installed since the uninstall (Shopify sends redact 48h later).
  if (shop.status === "INSTALLED") return { deleted: false as const, reason: "reinstalled" as const };

  await db.shop.delete({ where: { id: shop.id } }); // onDelete: Cascade handles child tables
  return { deleted: true as const };
}
