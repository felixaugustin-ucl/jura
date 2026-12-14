function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" }
  });
}

function constantTimeMatch(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let result = 0;
  for (let index = 0; index < a.length; index += 1) {
    result |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return result === 0;
}

async function sendWhatsAppRejection(context, row) {
  const accessToken = context.env.WHATSAPP_ACCESS_TOKEN || "";
  const phoneNumberId = context.env.WHATSAPP_PHONE_NUMBER_ID || "";

  if (!accessToken) return { sent: false, reason: "WhatsApp access token not configured" };
  if (!phoneNumberId) return { sent: false, reason: "WhatsApp sender not configured" };

  const firstName = String(row.first_name || "").trim();
  const body =
    `Hey ${firstName}, leider können wir deine Anmeldung für den 31.12. nicht bestätigen. ` +
    `Bei Fragen kannst du einfach auf diese Nachricht antworten.`;

  const response = await fetch(
    `https://graph.facebook.com/v23.0/${encodeURIComponent(phoneNumberId)}/messages`,
    {
      method: "POST",
      headers: {
        "authorization": `Bearer ${accessToken}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: row.phone.replace(/\D/g, ""),
        type: "text",
        text: { body },
        category: "utility"
      })
    }
  );

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    return {
      sent: false,
      reason: payload.error?.message || "WhatsApp API rejected the message",
      status: response.status
    };
  }

  return { sent: true, messageId: payload.messages?.[0]?.id || null };
}

export async function onRequestPost(context) {
  if (!context.env.DB) return json({ ok: false, error: "Database not configured" }, 503);

  let body;
  try {
    body = await context.request.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON" }, 400);
  }

  const configured = context.env.FELIX_ADMIN_PASSWORD || "";
  const password = body.password || "";
  if (!configured || !constantTimeMatch(password, configured)) {
    return json({ ok: false, error: "Unauthorized" }, 401);
  }

  const id = String(body.id || "");
  if (!id) return json({ ok: false, error: "Registration ID required" }, 422);

  const row = await context.env.DB.prepare(
    "SELECT id, first_name, phone FROM registrations WHERE id = ?"
  ).bind(id).first();
  if (!row) return json({ ok: false, error: "Registration not found" }, 404);

  await context.env.DB.prepare(
    "UPDATE registrations SET status = 'rejected', confirmed_at = NULL WHERE id = ?"
  ).bind(id).run();

  const notification = await sendWhatsAppRejection(context, row);
  return json({ ok: true, id, status: "rejected", notification });
}
