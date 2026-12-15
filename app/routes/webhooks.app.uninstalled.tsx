import type { ActionFunctionArgs } from "react-router";
import { handleWebhook } from "../services/webhook.server";
import { markShopUninstalled } from "../services/shop.server";

// app/uninstalled → revoke sessions, mark shop UNINSTALLED. Business data is kept until shop/redact (48h later).
export const action = ({ request }: ActionFunctionArgs) =>
  handleWebhook(request, async ({ shop }, { triggeredAt }) => {
    const result = await markShopUninstalled(shop, triggeredAt);
    if (result.skipped) return "skipped";
  });
