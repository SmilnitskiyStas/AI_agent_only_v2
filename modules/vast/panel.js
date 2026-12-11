// ---- Vast.ai ----
const vastBtn = el("button", { type: "button", textContent: "Vast.ai (GPU)" });
vastBtn.onclick = () => { showPanel("vastP"); vastSay(""); loadVast(); };
agentBtn.after(vastBtn);
function vastSay(text, bad) { const m = $("vastMsg"); m.textContent = text; m.style.color = bad ? "var(--bad)" : "var(--ok)"; }
async function vastAct(path, body, done) {
  vastSay("Виконується…");
  $("vastBody").querySelectorAll("button").forEach((b) => b.disabled = true);
  let text = done, bad = false;
  try {
    const r = await api(path, body);
    if (r.ok === false) { text = r.log; bad = true; }
    else if (r.failed && r.failed.length) { text = "Не вдалося знищити: " + r.failed.map((f) => `${f.id} (${f.error})`).join(", "); bad = true; }
  } catch (e) { text = e.message; bad = true; }
  await loadVast();
  vastSay(text, bad);
}
async function loadVast() {
  try { renderVast(await api("/api/vast")); } catch (e) { vastSay(e.message, true); }
}
const VAST_STATE = { pending: "чекає на ваше рішення", launching: "запускається (перевірте список інстансів)", launched: "запущено", failed: "не вдався", rejected: "відхилено", destroyed: "знищено" };
function renderVast(v) {
  const btn = (text, run, danger) => el("button", { type: "button", textContent: text, onclick: run, className: danger ? "danger" : "" });
  const h = (t) => el("h2", { style: "font-weight:500;margin-top:14px" }, t);
  const box = $("vastBody"); box.replaceChildren(h("Підключення"));
  box.append(tbl([], [
    ["Програма vastai", v.cli ? `встановлена${v.version ? " (" + v.version + ")" : ""}` : el("span", {}, "не встановлена ", btn("Встановити", () => confirm(`Встановити vastai ${v.wantedVersion} через pip (завантаження з PyPI)?`) && vastAct("/api/vast/install", {}, "vastai встановлено")))],
    ["API-ключ", v.keyPresent ? "збережений на цьому комп'ютері" : el("span", {}, "немає. Створіть ключ у консолі Vast.ai і виконайте у своєму терміналі: ", el("code", {}, "vastai set api-key ВАШ_КЛЮЧ"))],
    ["Проєкти", "Щоб підключити проєкт, додайте йому роль «Vast.ai (GPU)»: «Дії» → «Ролі»."],
  ]));
  const field = (id, label, value, step) => el("div", {}, el("label", { htmlFor: id }, label), el("input", { id, type: "number", step, min: "0", value: value ?? "" }));
  box.append(h("Ліміти"), el("div", { className: "grid" },
    field("vsPrice", "Макс. ціна за годину, $", v.settings.maxPricePerHour, "0.01"),
    field("vsMinutes", "Самовидалення через, хв", v.settings.maxMinutes, "1"),
    field("vsRam", "Мін. відеопам'ять, ГБ", v.settings.minGpuRamGb, "1"),
    btn("Зберегти", () => vastAct("/api/vast/settings", { maxPricePerHour: $("vsPrice").value, maxMinutes: $("vsMinutes").value, minGpuRamGb: $("vsRam").value, rtxOnly: $("vsRtx").checked }, "Ліміти збережено"))),
    el("div", { className: "opt" }, el("input", { type: "checkbox", id: "vsRtx", checked: v.settings.rtxOnly }), el("label", { htmlFor: "vsRtx", style: "margin:0;color:inherit;font-size:inherit" }, "Лише карти RTX", el("span", { className: "mut" }, "Для рендеру Blender Cycles з OptiX. Після зміни натисніть «Зберегти»."))));
  if (!v.settings.maxPricePerHour) box.append(el("div", { className: "mut", style: "color:var(--warn)" }, "Поки максимальна ціна не задана, пошук і запуск вимкнені."));
  box.append(h("Запити на запуск"));
  const reqs = v.requests.map((r) => [
    el("span", {}, `${r.offer.gpu}, ${r.offer.gpuRamGb} ГБ`, el("div", { className: "mut" }, r.image)),
    `$${r.offer.pricePerHour.toFixed(3)}/год; до $${r.maxCost} за ${r.maxMinutes} хв (без трафіку)`,
    el("span", {}, r.reason || "—", el("div", { className: "mut" }, r.project)),
    r.status === "pending"
      ? el("span", {}, btn("Запустити", () => confirm(`Запустити платний інстанс ${r.offer.gpu} за $${r.offer.pricePerHour.toFixed(3)}/год?\nСамовидалення не пізніше ніж через ${Math.min(r.maxMinutes, v.settings.maxMinutes)} хв; орієнтовно до $${r.maxCost} (без трафіку).`) && vastAct("/api/vast/approve", { id: r.id }, "Інстанс запущено")), " ", btn("Відхилити", () => vastAct("/api/vast/reject", { id: r.id }, "Запит відхилено"), true))
      : VAST_STATE[r.status] || r.status,
  ]);
  box.append(reqs.length ? tbl(["GPU і образ", "Ціна", "Навіщо", "Стан"], reqs) : el("div", { className: "mut" }, "Запитів немає."));
  box.append(h("Інстанси"));
  if (v.error) box.append(el("div", { style: "color:var(--bad)" }, v.error));
  if (!v.instances) box.append(el("div", { className: "mut" }, "Невідомо: потрібні vastai та ключ."));
  else if (!v.instances.length) box.append(el("div", { className: "mut" }, "Інстансів немає."));
  else box.append(tbl(["ID", "GPU", "Стан", "$/год", "Самовидалення", ""], v.instances.map((i) => [
    String(i.id), i.gpu || "—", i.status || "—", i.pricePerHour == null ? "—" : i.pricePerHour.toFixed(3),
    i.deadline ? new Date(i.deadline * 1000).toLocaleTimeString("uk-UA") : "—",
    i.ours ? btn("Знищити", () => confirm(`Знищити інстанс ${i.id}? Дані на ньому будуть втрачені.`) && vastAct("/api/vast/destroy", { id: i.id }, "Інстанс знищено"), true) : el("span", { className: "mut" }, "створений не системою"),
  ])));
  const mine = (v.instances || []).filter((i) => i.ours);
  if (mine.length) {
    box.append(h("Ollama на GPU"), el("div", { className: "mut" }, "Ставить Ollama на наш інстанс, качає модель (кілька хвилин, оплачується) і відкриває тунель на цей комп'ютер. Модель: qwen3.8:27b або hf.co/автор/репозиторій:квант."));
    box.append(el("div", { className: "grid" }, el("div", {}, el("label", { htmlFor: "vsModel" }, "Модель"), el("input", { id: "vsModel", type: "text", value: "qwen3.8:27b" })),
      ...mine.map((i) => btn(`Підняти на ${i.id}`, () => confirm(`Поставити Ollama і модель на інстанс ${i.id}? Він тарифікується весь цей час.`) && vastAct("/api/vast/ollama-up", { id: i.id, model: $("vsModel").value }, "Ollama готова")))));
    if (v.tunnel) box.append(el("div", {}, `Тунель відкритий: http://127.0.0.1:${v.tunnel.port} (інстанс ${v.tunnel.instance}). У PowerShell: `, el("code", {}, `$env:OLLAMA_HOST="127.0.0.1:${v.tunnel.port}"; ollama run qwen3.8:27b`), " ", btn("Зупинити і знищити", () => confirm("Закрити тунель і знищити інстанс?") && vastAct("/api/vast/ollama-down", { id: v.tunnel.instance }, "Тунель закрито, інстанс знищено"), true)));
  }
  if (v.instances && v.instances.some((i) => i.ours)) box.append(el("div", { className: "bar" }, btn("Знищити всі наші", () => confirm("Знищити всі інстанси, створені системою? Дані на них будуть втрачені.") && vastAct("/api/vast/destroy-all", {}, "Інстанси знищено"), true)));
}
$("vastRefresh").onclick = () => { vastSay(""); loadVast(); };
