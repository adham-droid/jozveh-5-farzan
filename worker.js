export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/state") {
      const auth = (request.headers.get("X-App-Token") || "").trim();
      const expectedToken = (env.APP_TOKEN || "farzan1405").trim();

      if (!auth || auth !== expectedToken) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
        });
      }

      if (!env.FARZAN_KV) {
        return new Response(JSON.stringify({ error: "KV binding FARZAN_KV is missing" }), {
          status: 500,
          headers: { "Content-Type": "application/json; charset=utf-8" }
        });
      }

      const key = "farzan_progress_v1";

      if (request.method === "GET") {
        const data = await env.FARZAN_KV.get(key);
        return new Response(data || "{}", {
          status: 200,
          headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
        });
      }

      if (request.method === "POST") {
        const body = await request.text();
        try {
          JSON.parse(body);
        } catch (e) {
          return new Response(JSON.stringify({ error: "Invalid JSON" }), {
            status: 400,
            headers: { "Content-Type": "application/json; charset=utf-8" }
          });
        }
        await env.FARZAN_KV.put(key, body);
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
        });
      }

      return new Response(JSON.stringify({ error: "Method Not Allowed" }), {
        status: 405,
        headers: { "Content-Type": "application/json; charset=utf-8" }
      });
    }

    return env.ASSETS.fetch(request);
  }
};
