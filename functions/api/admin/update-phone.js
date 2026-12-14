function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" }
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

  const configured = context.env.FELIX_ADMIN_PASSWORD || "";
  const password = body.password || "";
  if (!configured || !constantTimeMatch(password, configured)) {
    return json({ ok: false, error: "Unauthorized" }, 401);
  }

  const id = String(body.id || "");
  const phone = normalizePhone(body.phone);
  if (!id) return json({ ok: false, error: "Registration ID required" }, 422);
  if (!phone) return json({ ok: false, error: "Valid phone number required" }, 422);

  const row = await context.env.DB.prepare(
    "SELECT id FROM registrations WHERE id = ?"
  ).bind(id).first();
  if (!row) return json({ ok: false, error: "Registration not found" }, 404);

  await context.env.DB.prepare(
    "UPDATE registrations SET phone = ? WHERE id = ?"
  ).bind(phone, id).run();

  return json({ ok: true, id, phone });
}
