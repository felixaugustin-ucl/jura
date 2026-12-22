import * as registrations from "../functions/api/registrations.js";
import * as confirmation from "../functions/api/admin/confirm.js";
import * as rejection from "../functions/api/admin/reject.js";
import * as reset from "../functions/api/admin/reset.js";
import * as phoneUpdate from "../functions/api/admin/update-phone.js";
import * as proposals from "../functions/api/admin/proposals.js";
import * as analyticsRegistrations from "../functions/api/analytics/registrations.js";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === "/api/registrations") {
      const context = { request, env, ctx, params: {} };
      if (request.method === "POST") return registrations.onRequestPost(context);
      if (request.method === "GET") return registrations.onRequestGet(context);
      return new Response(JSON.stringify({ ok: false, error: "Method not allowed" }), {
        status: 405,
        headers: { "content-type": "application/json" }
      });
    }

    if (url.pathname === "/api/admin/confirm") {
      if (request.method !== "POST") {
        return new Response(JSON.stringify({ ok: false, error: "Method not allowed" }), {
          status: 405,
          headers: { "content-type": "application/json" }
        });
      }
      return confirmation.onRequestPost({ request, env, ctx, params: {} });
    }

    if (url.pathname === "/api/admin/reject") {
      if (request.method !== "POST") {
        return new Response(JSON.stringify({ ok: false, error: "Method not allowed" }), {
          status: 405,
          headers: { "content-type": "application/json" }
        });
      }
      return rejection.onRequestPost({ request, env, ctx, params: {} });
    }

    if (url.pathname === "/api/admin/reset") {
      if (request.method !== "POST") {
        return new Response(JSON.stringify({ ok: false, error: "Method not allowed" }), {
          status: 405,
          headers: { "content-type": "application/json" }
        });
      }
      return reset.onRequestPost({ request, env, ctx, params: {} });
    }

    if (url.pathname === "/api/admin/update-phone") {
      if (request.method !== "POST") {
        return new Response(JSON.stringify({ ok: false, error: "Method not allowed" }), {
          status: 405,
          headers: { "content-type": "application/json" }
        });
      }
      return phoneUpdate.onRequestPost({ request, env, ctx, params: {} });
    }

    if (url.pathname === "/api/moderator/propose") {
      if (request.method !== "POST") return new Response(null, { status: 405 });
      return proposals.onRequestPropose({ request, env, ctx, params: {} });
    }

    if (url.pathname === "/api/moderator/registrations") {
      if (request.method !== "GET") return new Response(null, { status: 405 });
      return proposals.onRequestListModerator({ request, env, ctx, params: {} });
    }

    if (url.pathname === "/api/admin/proposals") {
      if (request.method !== "GET") return new Response(null, { status: 405 });
      return proposals.onRequestListOwner({ request, env, ctx, params: {} });
    }

    if (url.pathname === "/api/admin/proposal-decide") {
      if (request.method !== "POST") return new Response(null, { status: 405 });
      return proposals.onRequestDecide({ request, env, ctx, params: {} });
    }

    if (url.pathname === "/api/analytics/registrations") {
      if (request.method !== "GET") {
        return new Response(JSON.stringify({ ok: false, error: "Method not allowed" }), {
          status: 405,
          headers: { "content-type": "application/json" }
        });
      }
      return analyticsRegistrations.onRequestGet({ request, env, ctx, params: {} });
    }

    if (url.pathname === "/admin" || url.pathname === "/admin/") {
      const adminUrl = new URL("/admin.html", request.url);
      return env.ASSETS.fetch(new Request(adminUrl.toString(), request));
    }

    if (url.pathname === "/calculation" || url.pathname === "/calculation/") {
      return Response.redirect(new URL("/analytics", request.url), 308);
    }

    if (url.pathname === "/analytics" || url.pathname === "/analytics/") {
      const calculationUrl = new URL("/calculation.html", request.url);
      return env.ASSETS.fetch(new Request(calculationUrl.toString(), request));
    }

    if (url.pathname === "/majid" || url.pathname === "/majid/") {
      const moderatorUrl = new URL("/moderator.html", request.url);
      return env.ASSETS.fetch(new Request(moderatorUrl.toString(), request));
    }

    if (url.pathname === "/moderator" || url.pathname === "/moderator/") {
      const moderatorUrl = new URL("/moderator.html", request.url);
      return env.ASSETS.fetch(new Request(moderatorUrl.toString(), request));
    }

    return env.ASSETS.fetch(request);
  }
};
