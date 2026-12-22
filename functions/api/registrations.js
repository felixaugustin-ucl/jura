function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store"
    }
  });
}

function normalizePhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) return `+${digits.slice(2)}`;
  if (digits.startsWith("0")) return `+49${digits.slice(1)}`;
  if (digits.startsWith("49")) return `+${digits}`;
  return `+${digits}`;
}

function constantTimeMatch(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let result = 0;
  for (let index = 0; index < a.length; index += 1) {
    result |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return result === 0;
}

export async function onRequestPost(context) {
  if (!context.env.DB) return json({ ok: false, error: "Database not configured" }, 503);

  let body;
  try {
    body = await context.request.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON" }, 400);
  }

  const firstName = String(body.firstName || "").trim();
  const lastName = String(body.lastName || "").trim();
  const phone = normalizePhone(body.phone);
  const slot = String(body.slot || "");
  const amount = slot === "19:30" ? Number(body.amount) : 0;

  if (!firstName || !lastName || !phone || !["19:30", "21:30"].includes(slot)) {
    return json({ ok: false, error: "Invalid registration" }, 422);
  }
  if (slot === "19:30" && (!Number.isInteger(amount) || amount < 15 || amount > 40)) {
    return json({ ok: false, error: "Amount must be between 15 and 40" }, 422);
  }

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const status = "pending";
  const confirmedAt = null;

  await context.env.DB.prepare(
    `INSERT INTO registrations
      (id, created_at, first_name, last_name, phone, slot, amount, status, confirmed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(id, createdAt, firstName, lastName, phone, slot, amount, status, confirmedAt).run();

  const whatsappNumber = phone.replace(/\D/g, "");
  const whatsappMessage = encodeURIComponent("Danke für deine Anmeldung. Wir bestätigen deine Teilnahme persönlich.");
  const whatsappUrl = `https://wa.me/${whatsappNumber}?text=${whatsappMessage}`;
  return json({
    ok: true,
    id,
    status,
    manualConfirmationUrl: whatsappUrl
  }, 201);
}

export async function onRequestGet(context) {
  if (!context.env.DB) return json({ ok: false, error: "Database not configured" }, 503);

  const configured = context.env.FELIX_ADMIN_PASSWORD || "";
  const password = context.request.headers.get("x-admin-password") || "";
  if (!configured || !constantTimeMatch(password, configured)) {
    return json({ ok: false, error: "Unauthorized" }, 401);
  }

  const result = await context.env.DB.prepare(
    "SELECT * FROM registrations ORDER BY created_at DESC"
  ).all();
  return json({ ok: true, registrations: result.results || [] });
}
