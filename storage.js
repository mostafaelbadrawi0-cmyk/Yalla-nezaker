const MAX_FILE = 200 * 1024 * 1024;
const MAX_USER_STORAGE = 5 * 1024 * 1024 * 1024;
const CHUNK_SIZE = 8 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["application/pdf", "image/png", "image/jpeg", "image/webp"]);

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}
function fail(message, status = 400) { return json({ error: message }, status); }
function safeName(name) { return String(name || "ملف").replace(/[\/\r\n\0]/g, "_").slice(0, 160) || "ملف"; }
async function reservedBytes(env, userId) {
  const [saved, pending] = await Promise.all([
    env.DB.prepare("SELECT COALESCE(SUM(size),0) AS total FROM materials WHERE user_id=?").bind(userId).first(),
    env.DB.prepare("SELECT COALESCE(SUM(size),0) AS total FROM material_uploads WHERE user_id=?").bind(userId).first()
  ]);
  return Number(saved?.total || 0) + Number(pending?.total || 0);
}

export async function handleMaterialStorage(request, env, user) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/materials")) return null;
  if (!env.STUDY_FILES) return fail("مساحة الملفات السحابية لم تُفعّل بعد.", 503);

  if (url.pathname === "/api/materials/upload-init" && request.method === "POST") {
    let body;
    try { body = await request.json(); } catch { return fail("بيانات الملف غير مكتملة."); }
    const name = safeName(body.name);
    const mime = String(body.mime || "");
    const size = Number(body.size);
    if (!Number.isSafeInteger(size) || size < 1 || size > MAX_FILE) return fail("الحد الأقصى للملف الواحد 200 ميجابايت.", 413);
    if (!ALLOWED_TYPES.has(mime)) return fail("احفظ ملف PDF أو صورة PNG أو JPEG أو WebP.");
    if (await reservedBytes(env, user.id) + size > MAX_USER_STORAGE) return fail("اكتملت المساحة الإجمالية البالغة 5 جيجابايت.", 413);
    const id = crypto.randomUUID();
    const objectKey = user.id + "/" + id;
    const createdAt = new Date().toISOString();
    const upload = await env.STUDY_FILES.createMultipartUpload(objectKey, { httpMetadata: { contentType: mime } });
    try {
      await env.DB.prepare("INSERT INTO material_uploads (user_id,id,name,mime,size,object_key,upload_id,created_at) VALUES (?,?,?,?,?,?,?,?)")
        .bind(user.id, id, name, mime, size, objectKey, upload.uploadId, createdAt).run();
    } catch (error) {
      await upload.abort();
      throw error;
    }
    return json({ id, chunkSize: CHUNK_SIZE, partCount: Math.ceil(size / CHUNK_SIZE) }, 201);
  }

  const partMatch = url.pathname.match(/^\/api\/materials\/upload-part\/([a-f0-9-]{36})\/(\d+)$/i);
  if (partMatch && request.method === "PUT") {
    const id = partMatch[1], partNumber = Number(partMatch[2]);
    const uploadRow = await env.DB.prepare("SELECT object_key,upload_id,size FROM material_uploads WHERE user_id=? AND id=?").bind(user.id, id).first();
    if (!uploadRow) return fail("جلسة رفع الملف غير موجودة.", 404);
    const partCount = Math.ceil(uploadRow.size / CHUNK_SIZE);
    if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > partCount) return fail("رقم جزء الملف غير صالح.");
    const expected = partNumber === partCount ? uploadRow.size - CHUNK_SIZE * (partCount - 1) : CHUNK_SIZE;
    const length = Number(request.headers.get("content-length") || 0);
    if (length !== expected) return fail("حجم جزء الرفع غير صحيح.", 413);
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength !== expected) return fail("لم يصل جزء الملف كاملًا.", 400);
    const upload = env.STUDY_FILES.resumeMultipartUpload(uploadRow.object_key, uploadRow.upload_id);
    const result = await upload.uploadPart(partNumber, bytes);
    return json({ partNumber, etag: result.etag });
  }

  const completeMatch = url.pathname.match(/^\/api\/materials\/upload-complete\/([a-f0-9-]{36})$/i);
  if (completeMatch && request.method === "POST") {
    const id = completeMatch[1];
    let body;
    try { body = await request.json(); } catch { return fail("قائمة أجزاء الملف غير صالحة."); }
    const uploadRow = await env.DB.prepare("SELECT name,mime,size,object_key,upload_id,created_at FROM material_uploads WHERE user_id=? AND id=?").bind(user.id, id).first();
    if (!uploadRow) return fail("جلسة رفع الملف غير موجودة.", 404);
    const count = Math.ceil(uploadRow.size / CHUNK_SIZE);
    if (!Array.isArray(body.parts) || body.parts.length !== count) return fail("لم تكتمل جميع أجزاء الملف.");
    const parts = body.parts.map(part => ({ partNumber: Number(part.partNumber), etag: String(part.etag || "") })).sort((a, b) => a.partNumber - b.partNumber);
    if (parts.some((part, index) => part.partNumber !== index + 1 || !/^[a-f0-9-]+$/i.test(part.etag))) return fail("تعذر التحقق من أجزاء الملف.");
    const upload = env.STUDY_FILES.resumeMultipartUpload(uploadRow.object_key, uploadRow.upload_id);
    await upload.complete(parts);
    await env.DB.prepare("INSERT INTO materials (user_id,id,name,mime,size,object_key,created_at) VALUES (?,?,?,?,?,?,?)")
      .bind(user.id, id, uploadRow.name, uploadRow.mime, uploadRow.size, uploadRow.object_key, uploadRow.created_at).run();
    await env.DB.prepare("DELETE FROM material_uploads WHERE user_id=? AND id=?").bind(user.id, id).run();
    return json({ item: { id, name: uploadRow.name, mime: uploadRow.mime, size: uploadRow.size, created_at: uploadRow.created_at } }, 201);
  }

  const uploadCancel = url.pathname.match(/^\/api\/materials\/upload\/([a-f0-9-]{36})$/i);
  if (uploadCancel && request.method === "DELETE") {
    const id = uploadCancel[1];
    const row = await env.DB.prepare("SELECT object_key,upload_id FROM material_uploads WHERE user_id=? AND id=?").bind(user.id, id).first();
    if (row) {
      await env.STUDY_FILES.resumeMultipartUpload(row.object_key, row.upload_id).abort();
      await env.DB.prepare("DELETE FROM material_uploads WHERE user_id=? AND id=?").bind(user.id, id).run();
    }
    return json({ ok: true });
  }

  const fileMatch = url.pathname.match(/^\/api\/materials\/([a-f0-9-]{36})\/file$/i);
  if (fileMatch && request.method === "GET") {
    const row = await env.DB.prepare("SELECT name,mime,object_key FROM materials WHERE user_id=? AND id=?").bind(user.id, fileMatch[1]).first();
    if (!row) return fail("الملف غير موجود.", 404);
    const object = await env.STUDY_FILES.get(row.object_key);
    if (!object) return fail("الملف غير موجود في مساحة التخزين.", 404);
    return new Response(object.body, { headers: { "content-type": row.mime, "content-disposition": "inline; filename=\"" + safeName(row.name) + "\"", "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
  }

  const deleteMatch = url.pathname.match(/^\/api\/materials\/([a-f0-9-]{36})$/i);
  if (deleteMatch && request.method === "DELETE") {
    const id = deleteMatch[1];
    const row = await env.DB.prepare("SELECT object_key FROM materials WHERE user_id=? AND id=?").bind(user.id, id).first();
    if (row) {
      await env.STUDY_FILES.delete(row.object_key);
      await env.DB.prepare("DELETE FROM materials WHERE user_id=? AND id=?").bind(user.id, id).run();
    }
    return json({ ok: true });
  }
  return fail("مسار المواد غير موجود.", 404);
}
