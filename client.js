import * as pdfjsLib from "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/6.5.438/pdf.min.mjs";

pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/6.5.438/pdf.worker.min.mjs";
const API = "https://mizakarty-study.mostafaelbadrawi0.workers.dev/api/study";
const MAX_IMAGE_CHARS = 1_300_000;
const fileInput = document.getElementById("file");
fileInput.accept = ".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp";
let selectedFile = null;

window.showFile = input => {
  selectedFile = input.files?.[0] || null;
  if (selectedFile) window.toast("تم اختيار " + selectedFile.name + ". اختار ملخصًا أو اختبارًا أو شرحًا صوتيًا.");
};

function jpegFromImage(image, maxWidth = 1200, quality = 0.65) {
  const scale = Math.min(1, maxWidth / image.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  let data = canvas.toDataURL("image/jpeg", quality);
  if (data.length > MAX_IMAGE_CHARS) data = canvas.toDataURL("image/jpeg", 0.4);
  canvas.width = canvas.height = 1;
  if (data.length > MAX_IMAGE_CHARS) throw new Error("الصورة كبيرة جدًا؛ قصّها أو صغّرها وحاول مرة أخرى.");
  return data;
}

async function imageFileAsJpeg(file) {
  const bitmap = await createImageBitmap(file);
  try { return jpegFromImage(bitmap); } finally { bitmap.close(); }
}

async function scannedPdfAsImages(file) {
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  const images = [];
  for (let pageNo = 1; pageNo <= Math.min(pdf.numPages, 6); pageNo++) {
    const page = await pdf.getPage(pageNo);
    const original = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(1.25, 1100 / original.width) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
    let image = canvas.toDataURL("image/jpeg", 0.58);
    if (image.length > MAX_IMAGE_CHARS) image = canvas.toDataURL("image/jpeg", 0.38);
    canvas.width = canvas.height = 1;
    if (image.length > MAX_IMAGE_CHARS) throw new Error("إحدى الصفحات كبيرة جدًا. جرّب ملفًا أقل دقة.");
    images.push(image);
  }
  return { images, totalPages: pdf.numPages };
}

function speak(text) {
  if (!("speechSynthesis" in window)) {
    window.toast("القراءة الصوتية غير متاحة في هذا المتصفح.");
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "ar-EG";
  utterance.rate = 0.94;
  const voices = window.speechSynthesis.getVoices();
  utterance.voice = voices.find(voice => voice.lang.toLowerCase().startsWith("ar-eg"))
    || voices.find(voice => voice.lang.toLowerCase().startsWith("ar"))
    || null;
  window.speechSynthesis.speak(utterance);
}

async function study(task, playAudio = false) {
  if (!selectedFile) { window.toast("ارفع ملف PDF أو صورة أولًا."); return; }
  window.speechSynthesis?.cancel();
  const box = document.getElementById("resultBox");
  const result = document.getElementById("resultContent");
  const title = document.getElementById("resultTitle");
  if (!box || !result || !title) { window.toast("تعذر فتح مساحة النتيجة. حدّث الصفحة وحاول مرة أخرى."); return; }
  box.hidden = false;
  title.textContent = task === "quiz" ? "اختبر نفسك" : task === "explain" ? "شرح صوتي للمادة" : "ملخص وشرح المادة";
  result.textContent = "جاري قراءة الملف وتجهيز النتيجة…";

  try {
    if (selectedFile.size > 15 * 1024 * 1024) throw new Error("الحد الحالي لحجم الملف 15 ميجابايت.");
    let text = "";
    let images = [];
    let scannedPageCount = 0;

    if (selectedFile.type === "application/pdf") {
      const pdf = await pdfjsLib.getDocument({ data: await selectedFile.arrayBuffer() }).promise;
      for (let pageNo = 1; pageNo <= Math.min(pdf.numPages, 50); pageNo++) {
        const page = await pdf.getPage(pageNo);
        const pageText = await page.getTextContent();
        text += pageText.items.map(item => item.str).join(" ") + "\n";
        if (text.length >= 24000) break;
      }
      text = text.slice(0, 24000).trim();
      if (!text) {
        const scanned = await scannedPdfAsImages(selectedFile);
        images = scanned.images;
        scannedPageCount = scanned.totalPages;
      }
    } else if (["image/png", "image/jpeg", "image/webp"].includes(selectedFile.type)) {
      images = [await imageFileAsJpeg(selectedFile)];
    } else {
      throw new Error("اختار PDF أو صورة PNG أو JPEG أو WebP.");
    }

    result.textContent = "جاري إنشاء النتيجة…";
    const response = await fetch(API, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ task, text, images })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "تعذر معالجة الملف.");
    result.textContent = data.result + (scannedPageCount > 6 ? "\n\nملاحظة: تمت قراءة أول 6 صفحات ممسوحة ضوئيًا فقط." : "");
    if (playAudio) speak(data.result);
  } catch (error) {
    result.textContent = "تعذر إكمال الطلب: " + error.message;
  }
}

window.startStudyTask = (task, playAudio = false) => study(task, playAudio);
document.getElementById("resultClose")?.addEventListener("click", () => {
  document.getElementById("resultBox").hidden = true;
  window.speechSynthesis?.cancel();
});

document.querySelectorAll("#tools .tool").forEach((card, index) => {
  const task = index === 0 ? "summary" : index === 1 ? "explain" : index === 2 ? "quiz" : null;
  if (!task) return;
  card.addEventListener("click", event => {
    event.stopImmediatePropagation();
    study(task, task === "explain");
  }, true);
});
