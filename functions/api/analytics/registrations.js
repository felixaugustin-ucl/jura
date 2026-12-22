function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store"
    }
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

export async function onRequestGet(context) {
  if (!context.env.DB) return json({ ok: false, error: "Database not configured" }, 503);

  const configured = context.env.ANALYTICS_PASSWORD || "celestial2027";
  const password = context.request.headers.get("x-analytics-password") || "";
  if (!constantTimeMatch(password, configured)) {
    return json({ ok: false, error: "Unauthorized" }, 401);
  }

  const result = await context.env.DB.prepare(
    "SELECT slot, amount, status FROM registrations"
  ).all();
  const registrations = result.results || [];
  const confirmed = registrations.filter((registration) =>
    registration.slot === "19:30" && registration.status === "confirmed"
  );
  const pending = registrations.filter((registration) =>
    registration.slot === "19:30" && registration.status === "pending"
  );

  return json({
    ok: true,
    dataSource: "live",
    confirmedAmounts: confirmed.map((registration) => Number(registration.amount) || 0),
    pendingAmounts: pending.map((registration) => Number(registration.amount) || 0)
  });
}
