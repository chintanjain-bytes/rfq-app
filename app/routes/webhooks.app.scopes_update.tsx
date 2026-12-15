import type { ActionFunctionArgs } from "react-router";
import db from "../db.server";
import { handleWebhook } from "../services/webhook.server";

// app/scopes_update → keep our copy of the granted scopes current.
export const action = ({ request }: ActionFunctionArgs) =>
  handleWebhook(request, async ({ shop, payload }) => {
    const current = ((payload as { current?: string[] }).current ?? []).join(",");
    await db.shop.updateMany({ where: { shopDomain: shop }, data: { grantedScopes: current } });
    await db.session.updateMany({ where: { shop, isOnline: false }, data: { scope: current } });
  });
