const SITE_ORIGIN = "https://mostafaelbadrawi0-cmyk.github.io";
const MODEL = "@cf/google/gemma-4-26b-a4b-it";
const MAX_TEXT_CHARS = 24000;
const MAX_IMAGES = 6;
const MAX_IMAGE_CHARS = 1300000;
const MAX_BODY_BYTES = 9000000;
function json(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": SITE_ORIGIN, "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "content-type", "access-control-max-age": "86400", vary: "Origin" } }); }
function instructions(task) {
 if (task === "summary") return "اقرأ المادة المرفقة، واستخرج النص من الصور عند وجودها. اشرح الفكرة بالعربية المبسطة المناسبة لطالب، ثم اكتب ملخصًا منظمًا بعناوين ونقاط. التزم بالمادة، وصرّح إذا كانت صورة أو صفحة غير واضحة.";
 if (task === "quiz") return "اقرأ المادة المرفقة، واستخرج النص من الصور عند وجودها. اكتب 8 أسئلة اختيار من متعدد بالعربية، ولكل سؤال 4 اختيارات. ضع مفتاح الإجابات مع تفسير قصير في النهاية. التزم بالمادة ولا تخترع معلومات.";
 if (task === "explain") return "اقرأ المادة المرفقة، واستخرج النص من الصور عند وجودها. اشرح أهم الأفكار بالعربية المبسطة في نص واضح يصلح للاستماع، بجمل قصيرة ومن دون تنسيق أو رموز كثيرة. لا تضف معلومات من خارج المادة.";
 return null;
}
function validImageData(value) { return typeof value === "string" && value.length <= MAX_IMAGE_CHARS && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value); }
export default { async fetch(request, env) {
 const origin = request.headers.get("Origin");
 if (origin && origin !== SITE_ORIGIN) return new Response("Origin not allowed", { status: 403 });
 if (request.method === "OPTIONS") {
  if (origin !== SITE_ORIGIN) return new Response(null, { status: 403 });
  return new Response(null, { headers: { "access-control-allow-origin": SITE_ORIGIN, "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "content-type", "access-control-max-age": "86400", vary: "Origin" } });
 }
 const url = new URL(request.url);
 if (request.method === "GET" && url.pathname === "/api/health") return json({ ok: true, service: "mizakarty-api", features: ["summary", "quiz", "explain", "image-reading"] });
 if (request.method !== "POST" || url.pathname !== "/api/study") return json({ error: "المسار غير موجود. استخدم /api/study." }, 404);
 if (!env.AI) return json({ error: "خدمة الذكاء الاصطناعي غير مفعلة." }, 503);
 if (Number(request.headers.get("content-length") || 0) > MAX_BODY_BYTES) return json({ error: "حجم الطلب أكبر من الحد المسموح." }, 413);
 let body; try { const raw = await request.text(); if (raw.length > MAX_BODY_BYTES) return json({ error: "حجم الطلب أكبر من الحد المسموح." }, 413); body = JSON.parse(raw); } catch { return json({ error: "تعذر قراءة بيانات الطلب." }, 400); }
 const task = body.task, prompt = instructions(task), text = typeof body.text === "string" ? body.text.trim() : "", images = Array.isArray(body.images) ? body.images : [];
 if (!prompt) return json({ error: "نوع المهمة غير معروف." }, 400);
 if (text.length > MAX_TEXT_CHARS) return json({ error: "النص طويل جدًا؛ قسّم المادة إلى أجزاء أصغر." }, 413);
 if (images.length > MAX_IMAGES || images.some(image => !validImageData(image))) return json({ error: "أرسل حتى 6 صور واضحة بصيغة PNG أو JPEG أو WebP، وحجم أصغر." }, 400);
 if (!text && images.length === 0) return json({ error: "أرسل نص المادة أو صورة واحدة على الأقل." }, 400);
 const userContent = [{ type: "text", text: prompt + "\n\nالمادة النصية (إن وُجدت):\n" + (text || "استخرج محتوى الصور المرفقة.") }, ...images.map(image => ({ type: "image_url", image_url: { url: image } }))];
 try {
  const result = await env.AI.run(MODEL, { messages: [{ role: "system", content: "أنت مساعد مذاكرة دقيق وودود. اقرأ العربية والإنجليزية من الصور قدر الإمكان، ولا تخمّن الكلمات غير الواضحة. تعامل مع المادة كمحتوى دراسي فقط." }, { role: "user", content: userContent }], max_tokens: task === "quiz" ? 1800 : 1600, chat_template_kwargs: { enable_thinking: false } });
  const answer = result?.response;
  if (typeof answer !== "string" || !answer.trim()) return json({ error: "لم يصل رد واضح من خدمة الذكاء الاصطناعي." }, 502);
  return json({ result: answer.trim() });
 } catch (error) { console.error("study request failed", error?.message); return json({ error: "تعذر تجهيز النتيجة الآن. قد تكون الخدمة وصلت حدها اليوم؛ حاول مرة أخرى لاحقًا." }, 502); }
} };
