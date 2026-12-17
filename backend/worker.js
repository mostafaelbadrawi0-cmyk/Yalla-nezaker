const SITE_ORIGIN = "https://mostafaelbadrawi0-cmyk.github.io";
const MODEL = "@cf/meta/llama-3.1-8b-instruct-fp8";
function json(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": SITE_ORIGIN, "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type", vary: "Origin" } }); }
export default { async fetch(request, env) {
 const origin = request.headers.get("Origin");
 if (origin !== SITE_ORIGIN) return new Response("Origin not allowed", { status: 403 });
 if (request.method === "OPTIONS") return new Response(null, { headers: { "access-control-allow-origin": SITE_ORIGIN, "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type", "access-control-max-age": "86400", vary: "Origin" } });
 if (request.method !== "POST") return json({ error: "استخدم طلب POST." }, 405);
 if (!env.AI) return json({ error: "خدمة الذكاء الاصطناعي لم تُربط بعد." }, 503);
 let body; try { body = await request.json(); } catch { return json({ error: "الطلب غير صالح." }, 400); }
 const text = typeof body.text === "string" ? body.text.trim() : ""; const task = body.task;
 if (!text) return json({ error: "لم أجد نصًا في المادة." }, 400);
 if (text.length > 24000) return json({ error: "الملف طويل جدًا الآن. ارفع جزءًا أقصر من المادة." }, 413);
 if (!["summary", "quiz"].includes(task)) return json({ error: "نوع الطلب غير مدعوم." }, 400);
 const instruction = task === "summary" ? "اشرح بالعربية المصرية المبسطة، ثم اكتب ملخصًا منظمًا للنص بعناوين ونقاط. التزم بمحتوى النص واذكر إن كانت هناك معلومة ناقصة." : "اكتب 8 أسئلة اختيار من متعدد بالعربية عن النص، بأربعة اختيارات لكل سؤال، ثم ضع الإجابات الصحيحة مع تفسير قصير في النهاية. لا تضف معلومات من خارج النص.";
 try { const result = await env.AI.run(MODEL, { messages: [{ role: "system", content: "أنت مساعد مذاكرة دقيق وودود للطلاب. لا تخترع معلومات." }, { role: "user", content: instruction + "\n\nالمادة:\n" + text }], max_tokens: 1200 }); const answer = result?.response; if (!answer) return json({ error: "لم يصل رد واضح من خدمة الذكاء الاصطناعي." }, 502); return json({ result: answer }); }
 catch (error) { console.error("AI request failed", error?.message); return json({ error: "تعذر إنشاء النتيجة الآن. حاول مرة أخرى بعد قليل." }, 502); }
} };
