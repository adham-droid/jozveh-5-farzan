# همیار آموزشی فرزان (نسخه Cloudflare Pages + KV)

## مراحل استقرار در کلودفلر
1. محتویات این فایل زیپ (`index.html` و پوشه `functions`) را در یک مخزن خصوصی گیت‌هاب قرار دهید.
2. در پنل Cloudflare به بخش **Storage & Databases → KV** بروید و یک Namespace جدید بسازید (مثلاً `FARZAN_KV`).
3. در بخش **Workers & Pages → Create → Pages** مخزن گیت‌هاب را متصل و Deploy کنید (تنظیمات Build command خالی و Output directory روی `/` یا خالی بماند).
4. در تنظیمات پروژه Pages:
   - **Settings → Bindings (یا Functions → KV namespace bindings):** متغیر `FARZAN_KV` را به Namespace مرحله ۲ وصل کنید.
   - **Settings → Variables and Secrets:** متغیر `APP_TOKEN` را با رمز ورود دلخواهتان اضافه کنید (اگر نگذارید، رمز پیش‌فرض `farzan1405` است).
5. یک بار **Retry deployment** بزنید تا تنظیمات اعمال شود.
