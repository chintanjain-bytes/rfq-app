import type { ActionFunctionArgs } from "react-router";
import { handleWebhook } from "../services/webhook.server";
import { handleDataRequest, type DataRequestPayload } from "../services/compliance.server";

// Mandatory compliance webhook – customers/data_request
export const action = ({ request }: ActionFunctionArgs) =>
  handleWebhook(request, async ({ shop, payload }) => {
    await handleDataRequest(shop, payload as DataRequestPayload);
  });
