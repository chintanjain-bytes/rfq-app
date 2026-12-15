import type { ActionFunctionArgs } from "react-router";
import db from "../db.server";
import { handleWebhook } from "../services/webhook.server";

type ScopesUpdatePayload = {
  current?: unknown;
  previous?: unknown;
};

function readScopes(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((scope): scope is string => typeof scope === "string").sort()
    : [];
}

// app/scopes_update → keep our copy of the granted scopes current.
export const action = ({ request }: ActionFunctionArgs) =>
  handleWebhook(request, async ({ shop, payload }) => {
    const scopesPayload = payload as ScopesUpdatePayload;
    const current = readScopes(scopesPayload.current).join(",");
    await db.shop.updateMany({ where: { shopDomain: shop }, data: { grantedScopes: current } });
    await db.session.updateMany({ where: { shop, isOnline: false }, data: { scope: current } });
  });
