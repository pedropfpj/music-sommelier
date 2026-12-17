import billingStore from "../lib/api/_billing-store.js";

const MAX_BYTES = 600000;

function json(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
  });
}

async function readWebhookBody(request) {
  const length = request.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_BYTES)) return null;
  if (!request.body) return null;

  // Enforce the byte limit even for streamed requests without Content-Length.
  // Preserve the exact UTF-8 input for Stripe signature verification.
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  let size = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      size += value.byteLength;
      if (size > MAX_BYTES) {
        reader.cancel().catch(() => {});
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
  } catch (_) {
    reader.cancel().catch(() => {});
    return null;
  } finally {
    reader.releaseLock();
  }
}

export default {
  async fetch(request) {
    if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
    const provider = new URL(request.url).searchParams.get("provider") || "";
    if (provider !== "stripe" && provider !== "apple") return json({ ok: false, error: "provider_not_found" }, 404);
    const signature = request.headers.get("stripe-signature") || "";
    if (provider === "stripe" && !signature) return json({ ok: false, error: "missing_signature" }, 400);
    try {
      const rawBody = await readWebhookBody(request);
      if (!rawBody) return json({ ok: false, error: "invalid_body" }, 400);
      const result = provider === "stripe"
        ? await billingStore.processStripeWebhook(rawBody, signature)
        : await billingStore.processAppleNotification(rawBody);
      return json({ ok: true, ...result });
    } catch (error) {
      const { code, status } = billingStore.publicBillingError(error, true);
      return json({ ok: false, error: code }, status);
    }
  }
};
