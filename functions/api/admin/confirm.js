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

async function sendWhatsAppConfirmation(context, row) {
  const accessToken = context.env.WHATSAPP_ACCESS_TOKEN || "";
  const phoneNumberId = context.env.WHATSAPP_PHONE_NUMBER_ID || "";

  if (!accessToken) return { sent: false, reason: "WhatsApp access token not configured" };
  if (!phoneNumberId) return { sent: false, reason: "WhatsApp sender not configured" };

  const firstName = String(row.first_name || "").trim();
  const slot = String(row.slot || "");

  let body;
  let buttonTitle = "";
  let buttonId = "";
  if (slot === "19:30") {
    body =
      `Hey ${firstName}! :) Danke für deine Zahlung! Wir sehen uns am 31.12.2026 um 19:30 Uhr.\n\n` +
      `Bis dann! 🍾\n21.12. Rückerstattung bei Absage. Bei Ausfall auch danach`;
    buttonTitle = "Rückerstattung";
    buttonId = "refund";
  } else {
    body =
      `Hey ${firstName}! :) Wir freuen uns, dass du ab 21:30 Uhr am 31.12. dabei bist.\n` +
      `Bitte bringe selbst Getränke mit.\n\nBis dann! 🍾`;
    buttonTitle = "Bis dann";
    buttonId = "confirmed";
  }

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
        type: "interactive",
        interactive: {
          type: "button",
          header: {
            type: "video",
            video: {
              link: "https://wild.felix-augustin-25.workers.dev/wild.mp4"
            }
          },
          body: { text: body },
          action: {
            buttons: buttonTitle
              ? [{ type: "reply", reply: { id: buttonId, title: buttonTitle } }]
              : []
          }
        },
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
    "SELECT first_name, last_name, phone, slot, amount FROM registrations WHERE id = ?"
  ).bind(id).first();
  if (!row) return json({ ok: false, error: "Registration not found" }, 404);

  const confirmedAt = new Date().toISOString();
  await context.env.DB.prepare(
    "UPDATE registrations SET status = 'confirmed', confirmed_at = ? WHERE id = ?"
  ).bind(confirmedAt, id).run();

  const whatsappNumber = row.phone.replace(/\D/g, "");
  const message = encodeURIComponent("Deine Teilnahme ist bestätigt. Wir freuen uns auf dich!");
  const notification = await sendWhatsAppConfirmation(context, row);
  return json({
    ok: true,
    id,
    status: "confirmed",
    notification,
    manualConfirmationUrl: `https://wa.me/${whatsappNumber}?text=${message}`
  });
}
