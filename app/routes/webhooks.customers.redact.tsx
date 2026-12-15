import type { ActionFunctionArgs } from "react-router";
import { handleWebhook } from "../services/webhook.server";
import { handleCustomerRedact, type CustomerRedactPayload } from "../services/compliance.server";

// Mandatory compliance webhook – customers/redact
export const action = ({ request }: ActionFunctionArgs) =>
  handleWebhook(request, async ({ shop, payload }) => {
    await handleCustomerRedact(shop, payload as CustomerRedactPayload);
  });
