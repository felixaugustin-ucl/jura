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

export async function onRequestPropose(context) {
  if (!context.env.DB) return json({ ok: false, error: "Database not configured" }, 503);

  let body;
  try {
    body = await context.request.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON" }, 400);
  }

  const configured = context.env.MAJD_ADMIN_PASSWORD || "";
  const password = body.password || "";
  if (!configured || !constantTimeMatch(password, configured)) {
    return json({ ok: false, error: "Unauthorized" }, 401);
  }

  const registrationId = String(body.id || "");
  const proposedStatus = String(body.status || "");
  if (!registrationId || !["confirmed", "rejected"].includes(proposedStatus)) {
    return json({ ok: false, error: "Invalid proposal" }, 422);
  }

  const registration = await context.env.DB.prepare(
    "SELECT id FROM registrations WHERE id = ?"
  ).bind(registrationId).first();
  if (!registration) return json({ ok: false, error: "Registration not found" }, 404);

  const existing = await context.env.DB.prepare(
    "SELECT id FROM registration_proposals WHERE registration_id = ? AND owner_decision = 'pending'"
  ).bind(registrationId).first();

  if (existing) {
    await context.env.DB.prepare(
      "UPDATE registration_proposals SET proposed_status = ?, proposed_at = ?, proposed_by = 'Majd' WHERE id = ?"
    ).bind(proposedStatus, new Date().toISOString(), existing.id).run();
  } else {
    await context.env.DB.prepare(
      `INSERT INTO registration_proposals
        (id, registration_id, proposed_status, proposed_by, proposed_at, owner_decision)
       VALUES (?, ?, ?, 'Majd', ?, 'pending')`
    ).bind(crypto.randomUUID(), registrationId, proposedStatus, new Date().toISOString()).run();
  }

  return json({ ok: true, registration_id: registrationId, proposed_status: proposedStatus });
}

export async function onRequestListOwner(context) {
  if (!context.env.DB) return json({ ok: false, error: "Database not configured" }, 503);

  const configured = context.env.FELIX_ADMIN_PASSWORD || "";
  const password = context.request.headers.get("x-admin-password") || "";
  if (!configured || !constantTimeMatch(password, configured)) {
    return json({ ok: false, error: "Unauthorized" }, 401);
  }

  const result = await context.env.DB.prepare(
    `SELECT p.*, r.first_name, r.last_name, r.phone, r.slot, r.amount
     FROM registration_proposals p
     JOIN registrations r ON r.id = p.registration_id
     WHERE p.owner_decision = 'pending'
     ORDER BY p.proposed_at DESC`
  ).all();

  return json({ ok: true, proposals: result.results || [] });
}

export async function onRequestListModerator(context) {
  if (!context.env.DB) return json({ ok: false, error: "Database not configured" }, 503);

  const configured = context.env.MAJD_ADMIN_PASSWORD || "";
  const password = context.request.headers.get("x-admin-password") || "";
  if (!configured || !constantTimeMatch(password, configured)) {
    return json({ ok: false, error: "Unauthorized" }, 401);
  }

  const [registrations, proposals] = await Promise.all([
    context.env.DB.prepare(
      "SELECT * FROM registrations ORDER BY created_at DESC"
    ).all(),
    context.env.DB.prepare(
      "SELECT * FROM registration_proposals WHERE owner_decision = 'pending' ORDER BY proposed_at DESC"
    ).all()
  ]);

  return json({
    ok: true,
    registrations: registrations.results || [],
    proposals: proposals.results || []
  });
}

export async function onRequestDecide(context) {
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

  const proposalId = String(body.id || "");
  const decision = String(body.decision || "");
  if (!proposalId || !["approved", "rejected"].includes(decision)) {
    return json({ ok: false, error: "Invalid decision" }, 422);
  }

  const proposal = await context.env.DB.prepare(
    "SELECT * FROM registration_proposals WHERE id = ?"
  ).bind(proposalId).first();
  if (!proposal) return json({ ok: false, error: "Proposal not found" }, 404);

  const finalStatus = decision === "approved"
    ? proposal.proposed_status
    : "rejected";
  const decidedAt = new Date().toISOString();

  await context.env.DB.prepare(
    "UPDATE registrations SET status = ?, confirmed_at = ? WHERE id = ?"
  ).bind(
    finalStatus,
    finalStatus === "confirmed" ? decidedAt : null,
    proposal.registration_id
  ).run();

  await context.env.DB.prepare(
    "DELETE FROM registration_proposals WHERE id = ?"
  ).bind(proposalId).run();

  return json({ ok: true, proposal_id: proposalId, status: finalStatus });
}
