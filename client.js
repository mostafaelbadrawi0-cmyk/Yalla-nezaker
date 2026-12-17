import * as pdfjsLib from "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/6.5.438/pdf.min.mjs";
pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/6.5.438/pdf.worker.min.mjs";
const API = "https://mizakarty-study.mostafaelbadrawi0.workers.dev";
let selectedFile = null;
const fileInput = document.getElementById("file");
fileInput.accept = ".pdf,application/pdf";
window.showFile = (input) => {
  selectedFile = input.files?.[0] || null;
  if (selectedFile) window.toast("تم اختيار " + selectedFile.name + ". اختار ملخص ذكي أو اختبر نفسك.");
};
async function makeResult(task) {
  if (!selectedFile) { window.toast("ارفع ملف PDF أولًا."); return; }
  let box = document.getElementById("resultBox");
  let result = document.getElementById("resultContent");
  if (!box) {
    box = document.createElement("section"); box.id = "resultBox"; box.className = "panel";
    result = document.createElement("div"); result.id = "resultContent"; box.append(result);
    document.querySelector(".hero").after(box);
  }
  box.hidden = false; result.textContent = "جاري قراءة الملف وإنشاء النتيجة…";
  try {
    if (selectedFile.size > 15 * 1024 * 1024) throw new Error("حجم الملف أكبر من 15 ميجابايت.");
    const pdf = await pdfjsLib.getDocument({ data: await selectedFile.arrayBuffer() }).promise;
    let text = "";
    for (let pageNo = 1; pageNo <= Math.min(pdf.numPages, 50); pageNo++) {
      const page = await pdf.getPage(pageNo), content = await page.getTextContent();
      text += content.items.map(item => item.str).join(" ") + "\n";
    }
    if (!text.trim()) throw new Error("لم أجد نصًا قابلًا للقراءة. ملفات الصور الممسوحة ضوئيًا غير مدعومة بعد.");
    const response = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ task, text }) });
    const data = await response.json(); if (!response.ok) throw new Error(data.error || "تعذر معالجة الملف.");
    result.textContent = data.result;
  } catch (error) { result.textContent = "تعذر إكمال الطلب: " + error.message; }
}
document.querySelectorAll("#tools .tool").forEach((card, index) => {
  if (index === 0 || index === 2) card.addEventListener("click", event => {
    event.stopImmediatePropagation(); makeResult(index === 0 ? "summary" : "quiz");
  }, true);
});
