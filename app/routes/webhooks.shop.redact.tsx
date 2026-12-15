import type { ActionFunctionArgs } from "react-router";
import { handleWebhook } from "../services/webhook.server";
import { handleShopRedact } from "../services/compliance.server";

// Mandatory compliance webhook – shop/redact (48h after uninstall → hard delete)
export const action = ({ request }: ActionFunctionArgs) =>
  handleWebhook(request, async ({ shop }) => {
    await handleShopRedact(shop);
  });
