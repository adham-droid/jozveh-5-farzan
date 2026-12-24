function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function normalizeUsername(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
}

async function hashPassword(username, password) {
  const data = new TextEncoder().encode(`farzan_salt_2026:${username}:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function authenticateUser(rawUser, rawPass, env) {
  const username = normalizeUsername(rawUser);
  const password = String(rawPass || "").trim();
  if (!username || !password) return null;

  // حساب اصلی فرزان (با حفظ کامل اطلاعات قبلی روی farzan_progress_v1)
  if (username === "farzan") {
    const mainToken = (env.APP_TOKEN || "farzan1405").trim();
    if (password === mainToken) {
      return {
        username: "farzan",
        displayName: "محمد فرزان",
        kvKey: "farzan_progress_v1"
      };
    }
    return null;
  }

  const profileRaw = await env.FARZAN_KV.get(`user_profile:${username}`);
  if (!profileRaw) return null;

  try {
    const profile = JSON.parse(profileRaw);
    const computedHash = await hashPassword(username, password);
    if (profile && profile.passHash === computedHash) {
      return {
        username,
        displayName: profile.displayName || username,
        kvKey: `user_progress:${username}`
      };
    }
  } catch (e) {}

  return null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/config") {
      const invite = (env.INVITE_CODE || "").trim();
      return jsonResponse({ ok: true, requireInvite: invite.length > 0 });
    }

    if (url.pathname === "/api/register") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "Method Not Allowed" }, 405);
      }
      if (!env.FARZAN_KV) {
        return jsonResponse({ error: "KV binding FARZAN_KV is missing" }, 500);
      }

      let body;
      try {
        body = await request.json();
      } catch (e) {
        return jsonResponse({ error: "درخواست نامعتبر است." }, 400);
      }

      const displayName = String(body.displayName || "").trim();
      const username = normalizeUsername(body.username);
      const password = String(body.password || "").trim();
      const inviteCode = String(body.inviteCode || "").trim();

      if (displayName.length < 2 || displayName.length > 40) {
        return jsonResponse({ error: "نام باید بین ۲ تا ۴۰ حرف باشد." }, 400);
      }
      if (username.length < 2 || username.length > 24 || !/^[a-z0-9_\u0600-\u06FF]+$/.test(username)) {
        return jsonResponse({ error: "نام کاربری فقط می‌تواند شامل حروف، اعداد و خط زیر (_) باشد." }, 400);
      }
      if (username === "farzan" || username === "admin") {
        return jsonResponse({ error: "این نام کاربری رزرو شده است؛ نام دیگری انتخاب کن." }, 409);
      }
      if (password.length < 4 || password.length > 64) {
        return jsonResponse({ error: "رمز عبور باید حداقل ۴ کاراکتر باشد." }, 400);
      }

      const requiredInvite = (env.INVITE_CODE || "").trim();
      if (requiredInvite && inviteCode !== requiredInvite) {
        return jsonResponse({ error: "کد دعوت کلاس اشتباه است." }, 403);
      }

      const existing = await env.FARZAN_KV.get(`user_profile:${username}`);
      if (existing) {
        return jsonResponse({ error: "این نام کاربری قبلاً ثبت شده است؛ نام دیگری انتخاب کن." }, 409);
      }

      const passHash = await hashPassword(username, password);
      const profile = {
        username,
        displayName,
        passHash,
        createdAt: new Date().toISOString()
      };

      await env.FARZAN_KV.put(`user_profile:${username}`, JSON.stringify(profile));

      // ثبت در فهرست کاربران برای مدیریت آسان در پنل KV
      try {
        const listRaw = await env.FARZAN_KV.get("users_list");
        const list = listRaw ? JSON.parse(listRaw) : [];
        list.push({ username, displayName, createdAt: profile.createdAt });
        await env.FARZAN_KV.put("users_list", JSON.stringify(list));
      } catch (e) {}

      return jsonResponse({ ok: true, username, displayName });
    }

    if (url.pathname === "/api/login") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "Method Not Allowed" }, 405);
      }
      if (!env.FARZAN_KV) {
        return jsonResponse({ error: "KV binding FARZAN_KV is missing" }, 500);
      }

      let body;
      try {
        body = await request.json();
      } catch (e) {
        return jsonResponse({ error: "درخواست نامعتبر است." }, 400);
      }

      const auth = await authenticateUser(body.username, body.password, env);
      if (!auth) {
        return jsonResponse({ error: "نام کاربری یا رمز عبور اشتباه است." }, 401);
      }

      return jsonResponse({
        ok: true,
        username: auth.username,
        displayName: auth.displayName
      });
    }

    if (url.pathname === "/api/state") {
      if (!env.FARZAN_KV) {
        return jsonResponse({ error: "KV binding FARZAN_KV is missing" }, 500);
      }

      const rawUser = request.headers.get("X-App-User") || "farzan";
      const rawToken = request.headers.get("X-App-Token") || "";
      const auth = await authenticateUser(rawUser, rawToken, env);

      if (!auth) {
        return jsonResponse({ error: "Unauthorized" }, 401);
      }

      if (request.method === "GET") {
        const data = await env.FARZAN_KV.get(auth.kvKey);
        return new Response(data || "{}", {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store"
          }
        });
      }

      if (request.method === "POST") {
        const body = await request.text();
        try {
          JSON.parse(body);
        } catch (e) {
          return jsonResponse({ error: "Invalid JSON" }, 400);
        }
        await env.FARZAN_KV.put(auth.kvKey, body);
        return jsonResponse({ ok: true });
      }

      return jsonResponse({ error: "Method Not Allowed" }, 405);
    }

    return env.ASSETS.fetch(request);
  }
};
