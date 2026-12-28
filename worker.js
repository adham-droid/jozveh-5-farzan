import { handleClassroom } from "./classroom.mjs";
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

function patchHtmlForMultiUserAndLessons(html) {
  // رفع خطای نحوی احتمالی در loadProgress
  html = html.replace(/if\s*\(\s*raw\s*\)\s*\{\s*if\s*\(\s*raw\s*\)\s*\{/g, "if (raw) {");

  // خنثی کردن تیترهای ثابت اولیه
  html = html.replace(
    /<title>[^<]*<\/title>/,
    "<title>همیار آموزشی پایه پنجم | معلم سخنگو و زنگ آزاد با آموزش</title>"
  );
  html = html.replace(
    '<h1 class="font-extrabold text-sm sm:text-lg text-slate-800 leading-tight">همیار آموزشی فرزان</h1>',
    '<h1 id="header-app-title" class="font-extrabold text-sm sm:text-lg text-slate-800 leading-tight">همیار آموزشی پایه پنجم</h1>'
  );
  html = html.replace(
    "معلم در حال خواندن متن برای محمد فرزان...",
    "معلم در حال خواندن متن..."
  );

  // اسکریپت جامع جایگزینی زنده نام کاربر فعال + نمایش واضح دروس سپری‌شده (سبز) و قفل (نارنجی)
  const runtimePatch = `
  <script>
    (function() {
      function getActiveNames() {
        var fullName = '';
        var user = '';
        try {
          if (typeof CloudSync !== 'undefined' && CloudSync.username) {
            user = CloudSync.username;
            fullName = (CloudSync.displayName || CloudSync.username || '').trim();
          } else {
            var rawSess = localStorage.getItem('farzan_cloud_session_v1');
            if (rawSess) {
              var s = JSON.parse(rawSess);
              if (s && s.username) {
                user = s.username;
                fullName = (s.displayName || s.username || '').trim();
              }
            }
          }
        } catch (e) {}

        if (!fullName) {
          fullName = (user === 'farzan') ? 'محمد فرزان' : 'دانش‌آموز';
        }
        var firstName = (fullName === 'محمد فرزان') ? 'فرزان' : (fullName.split(/\\s+/)[0] || fullName);
        return { username: user, fullName: fullName, firstName: firstName };
      }

      var isApplyingNames = false;
      function applyDynamicUserNames() {
        if (isApplyingNames) return;
        isApplyingNames = true;
        try {
          var info = getActiveNames();
          var appTitleEl = document.getElementById('header-app-title') || document.querySelector('header h1');
          var voiceStatusEl = document.getElementById('teacher-voice-status');

          if (info.username) {
            if (appTitleEl) appTitleEl.textContent = 'همیار آموزشی ' + info.fullName;
            if (voiceStatusEl && voiceStatusEl.textContent.indexOf('در حال خواندن متن') !== -1) {
              voiceStatusEl.textContent = 'معلم در حال خواندن متن برای ' + info.fullName + '...';
            }
            document.title = 'همیار آموزشی ' + info.fullName + ' | معلم سخنگو و زنگ آزاد با آموزش';
          } else {
            if (appTitleEl) appTitleEl.textContent = 'همیار آموزشی پایه پنجم';
            document.title = 'همیار آموزشی پایه پنجم | معلم سخنگو و زنگ آزاد با آموزش';
          }

          if (info.username && info.username !== 'farzan') {
            var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null, false);
            var node;
            while ((node = walker.nextNode())) {
              var val = node.nodeValue;
              if (val && val.indexOf('فرزان') !== -1) {
                var parentTag = node.parentNode && node.parentNode.nodeName;
                if (parentTag === 'SCRIPT' || parentTag === 'STYLE') continue;
                var updated = val
                  .replace(/محمد فرزان/g, info.fullName)
                  .replace(/فرزان/g, info.firstName);
                if (updated !== val) {
                  node.nodeValue = updated;
                }
              }
            }
            var inputs = document.querySelectorAll('input[placeholder], textarea[placeholder]');
            for (var i = 0; i < inputs.length; i++) {
              var ph = inputs[i].getAttribute('placeholder') || '';
              if (ph.indexOf('فرزان') !== -1) {
                inputs[i].setAttribute(
                  'placeholder',
                  ph.replace(/محمد فرزان/g, info.fullName).replace(/فرزان/g, info.firstName)
                );
              }
            }
          }
        } finally {
          isApplyingNames = false;
        }
      }

      if (typeof app !== 'undefined') {
        app.getStudentName = function() {
          return getActiveNames().fullName;
        };
        app.getStudentFirstName = function() {
          return getActiveNames().firstName;
        };

        if (typeof VoiceTeacher !== 'undefined' && VoiceTeacher.speak) {
          var origSpeak = VoiceTeacher.speak.bind(VoiceTeacher);
          VoiceTeacher.speak = function(text, statusLabel) {
            var info = getActiveNames();
            if (info.username && info.username !== 'farzan' && typeof text === 'string') {
              text = text.replace(/محمد فرزان/g, info.fullName).replace(/فرزان/g, info.firstName);
            }
            return origSpeak(text, statusLabel);
          };
        }

        app.togglePassedLesson = function(lessonId) {
          var self = this;
          var doToggle = function() {
            if (self.state.passedLessons[lessonId]) {
              delete self.state.passedLessons[lessonId];
            } else {
              self.state.passedLessons[lessonId] = true;
              self.state.passedLessonsConfigured = true;
            }
            if (typeof SoundFX !== 'undefined') SoundFX.flip();
            self.saveProgress();
            self.render();
          };
          if (this.state.view === 'passed-setup') {
            doToggle();
          } else {
            this.requireParentAuth(doToggle);
          }
        };

        var origRenderHome = app.renderHome.bind(app);
        app.renderHome = function() {
          var out = origRenderHome();
          Object.values(JOZVEH_DATA).forEach(function(subj) {
            var passedInSubj = subj.lessons.filter(function(l) { return !!app.state.passedLessons[l.id]; }).length;
            var lockedInSubj = subj.lessons.length - passedInSubj;
            var completedInSubj = subj.lessons.filter(function(l) { return !!app.state.completedLessons[l.id]; }).length;
            var pct = Math.round((passedInSubj / subj.lessons.length) * 100);
            var oldText = 'تکمیل‌شده: ' + completedInSubj + ' از ' + subj.lessons.length + ' درس';
            var newText = '✅ سپری‌شده: ' + passedInSubj + ' درس (🔒 ' + lockedInSubj + ' قفل)';
            out = out.replace(oldText, newText);
            var oldPct = '<span>' + Math.round((completedInSubj / subj.lessons.length) * 100) + '%</span>';
            var newPct = '<span>' + pct + '%</span>';
            out = out.replace(oldPct, newPct);
          });
          return out;
        };

        app.renderSubject = function() {
          var subj = JOZVEH_DATA[this.state.subjectId];
          if (!subj) return '';
          var self = this;
          var passedCount = subj.lessons.filter(function(l) { return !!self.state.passedLessons[l.id]; }).length;
          var lockedCount = subj.lessons.length - passedCount;

          var cardsHtml = subj.lessons.map(function(l) {
            var isPassed = !!self.state.passedLessons[l.id];
            var isQuizPassed = !!self.state.completedLessons[l.id];
            var fcCount = l.enrichedCards ? l.enrichedCards.length : l.flashcards.length;
            var prCount = l.enrichedPractice ? l.enrichedPractice.length : l.quiz.length;

            var cardStyle = isPassed
              ? 'bg-emerald-50/85 border-2 border-emerald-400 shadow-sm'
              : 'bg-amber-50/60 border-2 border-dashed border-amber-300';

            var iconStyle = isPassed
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'bg-amber-200 text-amber-900 border border-amber-300';

            var statusText = isPassed
              ? (isQuizPassed ? '✅ سپری‌شده با قبولی در آزمون (آزاد در بازی‌ها و آزمون جامع)' : '✅ سپری‌شده (ثبت‌شده توسط والدین)')
              : '🔒 قفل در بازی‌ها و آزمون جامع — با نمره ۸۰٪ در آزمون آزاد می‌شود';

            return '<div class="rounded-3xl p-4 ' + cardStyle + ' hover:shadow-md transition animate-pop">' +
              '<div class="flex items-start justify-between gap-2 mb-3">' +
                '<div class="flex items-center gap-2.5 min-w-0">' +
                  '<span class="w-9 h-9 rounded-xl ' + iconStyle + ' font-black text-xs flex items-center justify-center shrink-0">' +
                    (isPassed ? '✓' : '🔒') +
                  '</span>' +
                  '<div class="min-w-0">' +
                    '<h3 class="font-black text-sm sm:text-base ' + (isPassed ? 'text-emerald-950' : 'text-slate-800') + ' truncate">' + l.title + '</h3>' +
                    '<div class="text-[11px] font-bold mt-0.5 ' + (isPassed ? 'text-emerald-700' : 'text-amber-800') + '">' + statusText + '</div>' +
                  '</div>' +
                '</div>' +
                '<button onclick="app.togglePassedLesson(\\'' + l.id + '\\')" title="تغییر وضعیت قفل با رمز والدین" class="shrink-0 text-[11px] px-2.5 py-1 rounded-xl font-black transition ' + (isPassed ? 'bg-emerald-600 text-white hover:bg-emerald-700' : 'bg-amber-200 text-amber-950 hover:bg-amber-300') + '">' +
                  (isPassed ? '✅ سپری‌شده' : '🔒 قفل') +
                '</button>' +
              '</div>' +
              '<div class="grid grid-cols-4 gap-1.5">' +
                '<button onclick="app.openLesson(\\'' + subj.id + '\\', \\'' + l.id + '\\', \\'notes\\')" class="py-2 px-1 rounded-xl bg-white hover:bg-slate-100 border border-slate-200/80 text-slate-700 text-[11px] font-bold transition">📖 جزوه</button>' +
                '<button onclick="app.openLesson(\\'' + subj.id + '\\', \\'' + l.id + '\\', \\'cards\\')" class="py-2 px-1 rounded-xl bg-white hover:bg-sky-50 border border-sky-200/80 text-sky-700 text-[11px] font-bold transition">🗂️ ' + fcCount + ' کارت</button>' +
                '<button onclick="app.openLesson(\\'' + subj.id + '\\', \\'' + l.id + '\\', \\'practice\\')" class="py-2 px-1 rounded-xl bg-white hover:bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-[11px] font-bold transition">🧩 ' + prCount + ' تمرین</button>' +
                '<button onclick="app.startLessonQuiz(\\'' + subj.id + '\\', \\'' + l.id + '\\')" class="py-2 px-1 rounded-xl ' + (isPassed ? 'bg-indigo-600 hover:bg-indigo-700 text-white' : 'bg-amber-500 hover:bg-amber-600 text-slate-950') + ' text-[11px] font-black transition shadow-xs">' +
                  (isPassed ? '✍️ آزمون' : '🔓 آزمون (۸۰٪)') +
                '</button>' +
              '</div>' +
            '</div>';
          }).join('');

          return '<div class="mb-4 flex flex-wrap items-center justify-between gap-3 animate-pop">' +
            '<div class="flex items-center gap-3">' +
              '<button onclick="app.goHome()" class="px-3.5 py-2 rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold shadow-xs">← بازگشت به خانه</button>' +
              '<div class="flex items-center gap-2.5">' +
                '<span class="text-3xl">' + subj.icon + '</span>' +
                '<div>' +
                  '<h2 class="text-xl font-black text-slate-800">' + subj.title + '</h2>' +
                  '<p class="text-xs text-slate-500">' + subj.subtitle + '</p>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="flex flex-wrap items-center gap-2">' +
              '<button onclick="app.openPassedSetup()" class="px-3.5 py-2.5 rounded-2xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-extrabold transition">🔐 مدیریت قفل دروس (والدین)</button>' +
              '<button onclick="app.startOralSession(\\'' + subj.id + '\\')" class="px-4 py-2.5 rounded-2xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-extrabold transition">🎙️ امتحان شفاهی کل کتاب</button>' +
              '<button onclick="app.startSubjectQuiz(\\'' + subj.id + '\\')" class="px-4 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold shadow-sm transition">✍️ آزمون جامع (۱۵ سوال)</button>' +
            '</div>' +
          '</div>' +
          '<div class="mb-5 p-3.5 rounded-2xl bg-white border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-2 text-xs animate-pop">' +
            '<div class="flex flex-wrap items-center gap-2.5">' +
              '<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-100 text-emerald-900 font-black">✅ سپری‌شده (آزاد): ' + passedCount + ' درس</span>' +
              '<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-100 text-amber-900 font-black">🔒 قفل (سپری‌نشده): ' + lockedCount + ' درس</span>' +
            '</div>' +
            '<span class="text-[11px] text-slate-500 font-semibold">💡 با کسب حداقل <b>۸۰٪</b> در آزمون هر درس قفل، کارت آن سبز و آزاد می‌شود.</span>' +
          '</div>' +
          '<div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">' + cardsHtml + '</div>';
        };

        var origRender = app.render.bind(app);
        app.render = function() {
          origRender();
          applyDynamicUserNames();
        };
      }

      if (typeof CloudSync !== 'undefined') {
        var origUpdateBadge = CloudSync.updateUserBadge.bind(CloudSync);
        CloudSync.updateUserBadge = function() {
          origUpdateBadge();
          applyDynamicUserNames();
        };
        var origSetSession = CloudSync.setSession.bind(CloudSync);
        CloudSync.setSession = function(u, d, t) {
          origSetSession(u, d, t);
          applyDynamicUserNames();
        };
      }

      var observer = new MutationObserver(function() {
        applyDynamicUserNames();
      });
      observer.observe(document.body, { childList: true, subtree: true });

      applyDynamicUserNames();
      if (typeof app !== 'undefined') app.render();
    })();
  </script>
  `;

  return html.replace("</body>", runtimePatch + "\n</body>");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/classroom/v1/")) {
      return await handleClassroom(request, env);
    }
    // The standalone teacher UI is not modified by legacy student-page patches.
    if (url.pathname === "/classroom.html" || url.pathname === "/classroom-labels.js") {
      return await env.ASSETS.fetch(request);
    }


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

    const assetResponse = await env.ASSETS.fetch(request);
    const contentType = assetResponse.headers.get("Content-Type") || "";
    const isHtmlPath = url.pathname === "/" || url.pathname.endsWith(".html");

    if (contentType.includes("text/html") || isHtmlPath) {
      const rawHtml = await assetResponse.text();
      const fixedHtml = patchHtmlForMultiUserAndLessons(rawHtml);
      const newHeaders = new Headers(assetResponse.headers);
      newHeaders.set("Content-Type", "text/html; charset=utf-8");
      newHeaders.set("Cache-Control", "no-store, no-cache, must-revalidate");
      newHeaders.delete("Content-Length");
      return new Response(fixedHtml, {
        status: assetResponse.status,
        headers: newHeaders
      });
    }

    return assetResponse;
  }
};
