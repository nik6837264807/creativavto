// ==========================================
// ЧАСТЬ 1: ЯДРО, АВТОРИЗАЦИЯ И НАВИГАЦИЯ
// ==========================================

var isLoginMode = false;
var showArchive = false;
var selectedPlanId = "plan_6m";
var cachedPlans = [];
var forceShowPlans = false;

// ===== ТЕМА =====
function getStoredTheme() {
  try { return localStorage.getItem("creativavto_theme") || "system"; } catch (_) { return "system"; }
}
function applyTheme(mode) {
  const html = document.documentElement;
  let finalMode = mode;
  if (mode !== "light" && mode !== "dark") {
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    finalMode = prefersDark ? "dark" : "light";
  }
  html.setAttribute("data-theme", finalMode);
  document.querySelectorAll(".theme-toggle .theme-seg").forEach(el => {
    el.classList.toggle("active", el.getAttribute("data-mode") === finalMode);
  });
  try { localStorage.setItem("creativavto_theme", finalMode); } catch (_) {}
}
function toggleThemeMode() {
  const cur = getStoredTheme();
  // Переключаем только день/ночь. Если в localStorage осталось "system" —
  // определим текущее по системной теме и переключим на противоположное.
  let effective = cur;
  if (effective !== "light" && effective !== "dark") {
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    effective = prefersDark ? "dark" : "light";
  }
  const next = effective === "light" ? "dark" : "light";
  applyTheme(next);
}
applyTheme(getStoredTheme());
// Системная тема больше не используется — переключатель только день/ночь.

var state = (function () {
  try {
    return JSON.parse(localStorage.getItem("creativavto_session") || "null");
  } catch (e) {
    console.warn("Повреждённая сессия, сбрасываем", e);
    localStorage.removeItem("creativavto_session");
    return null;
  }
})();

function toggleTermsCheckbox() {
  const cb = document.getElementById("agree-terms-cb");
  const customBox = document.getElementById("custom-checkbox");
  const checkmark = document.getElementById("checkmark");
  if (!cb || !customBox || !checkmark) return;
  cb.checked = !cb.checked;
  customBox.setAttribute("aria-checked", cb.checked ? "true" : "false");
  if (cb.checked) {
    customBox.style.background = "var(--accent)";
    customBox.style.borderColor = "var(--accent)";
    checkmark.style.display = "block";
    checkmark.style.color = "#fff";
  } else {
    customBox.style.background = "var(--glass-2)";
    customBox.style.borderColor = "var(--accent)";
    checkmark.style.display = "none";
  }
}

// Управление галочкой с клавиатуры (пробел или Enter)
document.addEventListener("keydown", (e) => {
  if ((e.key === " " || e.key === "Enter") && e.target && e.target.id === "custom-checkbox") {
    e.preventDefault();
    toggleTermsCheckbox();
  }
});

// Адрес вашего сервера (Cloudflare Worker)
const API_BASE = "https://d5dpuo0j52d7er2toebt.y1haggxy.apigw.yandexcloud.net";

// Единая функция запросов к серверу. withToken=true добавляет подтверждение входа.
async function apiFetch(path, body, withToken = true) {
  const headers = { "Content-Type": "application/json" };
  if (withToken) {
    const user = window._fb && window._fb.auth.currentUser;
    if (!user) throw new Error("Сессия истекла, войдите заново");
    headers.Authorization = "Bearer " + (await user.getIdToken());
  }
  let r;
  try {
    r = await fetch(API_BASE + path, { method: "POST", headers, body: JSON.stringify(body || {}) });
  } catch (e) {
    throw new Error("Нет связи с сервером. Проверьте интернет.");
  }
  let data = {};
  try { data = await r.json(); } catch (_) {}
  if (!r.ok) throw new Error(data.error || "Ошибка сервера (" + r.status + ")");
  return data;
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

var isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
var isStandalone = window.navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
if (isIos && !isStandalone) {
  document.getElementById("ios-install-hint")?.classList.remove("hidden");
}

function saveSession(data) {
  state = { ...(state || {}), ...data };
  localStorage.setItem("creativavto_session", JSON.stringify(state));
  updateHeaderCar();
}

function updateHeaderCar() {
  if (!state) return;
  const brand = (state.carModel || "").trim().split(" ")[0] || "Выбрать авто";
  document.getElementById("header-car").textContent = brand;
  document.getElementById("book-title").textContent = `Сервисная книжка: ${state.carModel || ""}`;
  document.getElementById("new-app-title").textContent = state.carModel
    ? `Новая заявка (${state.carModel})`
    : "Новая заявка";
}

function toggleAuthMode() {
  isLoginMode = !isLoginMode;
  document.getElementById("reg-fields").classList.toggle("hidden", isLoginMode);
  document.getElementById("consent-row")?.classList.toggle("hidden", isLoginMode);
  document.getElementById("auth-subtitle").textContent = isLoginMode ? "Восстановление сервисной книжки" : "Регистрация автовладельца";
  document.getElementById("auth-submit-btn").textContent = isLoginMode ? "Войти и восстановить данные" : "Создать сервисную книжку";
  document.getElementById("auth-toggle-btn").textContent = isLoginMode ? "Впервые у нас? Зарегистрироваться" : "Уже есть аккаунт / сменил телефон? Войти";
  document.getElementById("forgot-pass-btn")?.classList.toggle("hidden", !isLoginMode); // 👈 ПОКАЗЫВАЕМ ТОЛЬКО ПРИ ВХОДЕ
}

async function handleAuth() {
  const btn = document.getElementById("auth-submit-btn");
  if (!window._fb) return alert("Не удалось загрузить службы приложения. Проверьте интернет и обновите страницу.");

  const phone = document.getElementById("auth-phone").value.trim();
  const password = document.getElementById("auth-pass").value.trim();
  if (!phone || !password) return alert("Введите телефон и кодовое слово");
  if (!isLoginMode) {
    const consent = document.getElementById("auth-consent");
    if (!consent || !consent.checked) return alert("Для регистрации нужно согласие на обработку персональных данных.");
  }

  btn.disabled = true;
  try {
    let data;
        if (isLoginMode) {
      data = await apiFetch("/auth-login", { phone, password }, false);
    } else {
      const name = document.getElementById("auth-name").value.trim();
      if (!name) return alert("Введите ваше имя");
      data = await apiFetch("/auth-register", { phone, password, name, consent: true }, false);
    }

        await window._fb.signInWithCustomToken(window._fb.auth, data.token);

    // 👇 СОХРАНЯЕМ session_id
    if (data.session_id) {
      localStorage.setItem("creativavto_session_id", data.session_id);
    }

    const p = data.profile;
    const car = (p.cars && p.cars[0]) || null;
    saveSession({
      clientId: p.clientId, name: p.name, phone: p.phone,
      activeCarId: car ? car.id : "",
      carModel: car ? car.car_model : "", carPlate: car ? (car.car_plate || "") : "",
      carVin: car ? (car.vin || "") : "", carYear: car ? (car.year || "") : "",
      carEngine: car ? (car.engine_volume || "") : "",
      subscriptionUntil: p.subscriptionUntil,
    });
    initApp();
  } catch (e) {
    console.error("handleAuth error", e);
    alert(e.message);
  } finally {
    btn.disabled = false;
  }
}

function switchTab(idx) {
  if (idx !== 0) forceShowPlans = false;
  const tabs = [0, 1, 2, 3];
  const navItems = document.querySelectorAll(".nav-item");
  tabs.forEach((i) => {
    const el = document.getElementById(`tab-${i}`);
    if (el) el.classList.toggle("hidden", i !== idx);
    if (navItems[i]) navItems[i].classList.toggle("active", i === idx);
  });
  document.getElementById("tab-settings")?.classList.add("hidden");
  document.getElementById("bottom-nav")?.classList.remove("hidden");

  if (idx === 0) { refreshSubscriptionStatus(); loadNextToUnread(); }
  if (idx === 1) loadServiceBook();
  if (idx === 2) loadAppointments();
  if (idx === 3) { loadMessages(); syncPushButtonState(); }
}

async function addPersonalNote() {
  if (!state || !state.clientId) return alert("Ошибка сессии. Войдите заново.");

  // Загружаем авто клиента
  let cars = [];
  try {
    const q = window._fb.query(
      window._fb.collection(window._fb.db, "cars"),
      window._fb.where("client_id", "==", state.clientId)
    );
    const snap = await window._fb.getDocs(q);
    cars = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (e) {
    console.warn("Не удалось загрузить авто", e);
  }

  let pickedCar = null;
    if (cars.length === 0) {
    if (!state.activeCarId) return alert("Сначала добавьте автомобиль в гараже.");
    pickedCar = {
      id: state.activeCarId,
      car_model: state.carModel || "",
      car_plate: state.carPlate || "",
      vin: state.carVin || ""
    };
  } else if (cars.length === 1) {
    pickedCar = cars[0];
  } else {
    // Больше одного авто — показываем выбор
    const list = cars
      .map((c, i) => `${i + 1}. ${c.car_model || "Без модели"}${c.car_plate ? " (" + c.car_plate + ")" : ""}${c.vin ? " · VIN: " + c.vin : ""}`)
      .join("\n");
    const answer = prompt("Выберите автомобиль (введите номер):\n\n" + list, "1");
    if (answer === null) return;
    const idx = parseInt(answer, 10) - 1;
    if (!Number.isFinite(idx) || idx < 0 || idx >= cars.length) {
      return alert("Неверный номер автомобиля");
    }
    pickedCar = cars[idx];
  }

  const text = prompt("Что сделали по автомобилю?");
  if (!text) return;

  const mileageInput = prompt(
    "Введите пробег на момент ремонта (км):",
    document.getElementById("mileage-input").value || "0"
  );
  if (mileageInput === null) return;
  const mileage = parseInt(mileageInput || "0", 10);
  if (!Number.isFinite(mileage) || mileage < 0) return alert("Некорректный пробег");

  const today = new Date().toISOString().split("T")[0];

  try {
    await window._fb.addDoc(window._fb.collection(window._fb.db, "service_records"), {
      client_id: state.clientId,
      car_id: pickedCar.id || null,
      vin: (pickedCar.vin || "").toUpperCase(),
      record_date: today,
      mileage,
      description: text.trim(),
      is_official: false
    });
        // Если заметка добавлена не для активного авто — переключаемся на него,
    // чтобы запись сразу была видна в журнале
    if (pickedCar.id && pickedCar.id !== state.activeCarId) {
      selectCar(pickedCar);
    } else {
      loadServiceBook();
    }
  } catch (e) {
    alert("Ошибка добавления записи: " + e.message);
  }
}

async function openSettings() {
  if (!state || !state.clientId) return alert("Ошибка сессии. Войдите заново.");
  forceShowPlans = false;
  [0, 1, 2, 3].forEach((i) => document.getElementById(`tab-${i}`).classList.add("hidden"));
  document.getElementById("bottom-nav").classList.add("hidden");
  document.getElementById("tab-settings").classList.remove("hidden");
  applySubscriptionUi();

  try {
    const docSnap = await window._fb.getDoc(window._fb.doc(window._fb.db, "clients", state.clientId));
    if (docSnap.exists()) {
      const cl = docSnap.data();
      const phoneEl = document.getElementById("set-phone");
      if (phoneEl) phoneEl.value = cl.phone || "";
    }
  } catch (e) { console.error("Ошибка загрузки профиля", e); }
}

function closeSettings() {
  forceShowPlans = false;
  switchTab(0);
}

// ==========================================
// ЧАСТЬ 2: ПОДПИСКА И ИИ-АВТОМЕХАНИК
// ==========================================

function isSubscriptionActive() {
  if (!state || !state.subscriptionUntil) return false;
  return new Date(state.subscriptionUntil).getTime() > Date.now();
}

function applySubscriptionUi() {
  const active = isSubscriptionActive();
  const unlockedEl = document.getElementById("ai-unlocked-area");
  const lockedEl = document.getElementById("ai-locked-area");
  const statusEl = document.getElementById("sub-status-text");

  if (forceShowPlans) {
    if (unlockedEl && lockedEl) { unlockedEl.classList.add("hidden"); lockedEl.classList.remove("hidden"); }
    if (statusEl) {
      if (active) statusEl.innerHTML = `<span style="color:var(--green); font-weight:700;">✅ Активна до ${new Date(state.subscriptionUntil).toLocaleDateString("ru-RU")}</span>`;
      else statusEl.innerHTML = `<span style="color:var(--red); font-weight:700;">⛔ Не активна (ИИ первого экрана ограничен)</span>`;
    }
    if (!cachedPlans.length) loadSubscriptionPlans();
    return;
  }

  if (unlockedEl && lockedEl) { unlockedEl.classList.toggle("hidden", !active); lockedEl.classList.toggle("hidden", active); }
  if (statusEl) {
    if (active) statusEl.innerHTML = `<span style="color:var(--green); font-weight:700;">✅ Активна до ${new Date(state.subscriptionUntil).toLocaleDateString("ru-RU")}</span>`;
    else statusEl.innerHTML = `<span style="color:var(--red); font-weight:700;">⛔ Не активна (ИИ первого экрана ограничен)</span>`;
  }
  if (!active) loadSubscriptionPlans();
}

async function refreshSubscriptionStatus() {
  if (!state || !state.clientId) return;
  try {
    const docSnap = await window._fb.getDoc(window._fb.doc(window._fb.db, "clients", state.clientId));
    if (docSnap.exists()) saveSession({ subscriptionUntil: docSnap.data().subscription_until || null });
  } catch (e) { console.error(e); }
  applySubscriptionUi();
}

async function loadSubscriptionPlans() {
  try {
    const q = window._fb.query(window._fb.collection(window._fb.db, "subscription_plans"), window._fb.where("is_active", "==", true));
    const snap = await window._fb.getDocs(q);
    let plans = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));

    if (plans.length === 0) {
      plans = [
        { id: "plan_3m", title: "Пакет 3 месяца", months: 3, price_rub: 285, badge: "Базовый", is_active: true, sort_order: 1 },
        { id: "plan_6m", title: "Пакет 6 месяцев", months: 6, price_rub: 540, badge: "Выгодно", is_active: true, sort_order: 2 },
        { id: "plan_12m", title: "Пакет 12 месяцев", months: 12, price_rub: 900, badge: "Максимум", is_active: true, sort_order: 3 },
      ];
    }

    cachedPlans = plans.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    if (cachedPlans.length > 0 && !cachedPlans.some((p) => p.id === selectedPlanId)) {
      selectedPlanId = cachedPlans[0].id;
    }
    renderPlansList();
  } catch (e) { console.error("Ошибка загрузки тарифов", e); }
}

function renderPlansList() {
  const box = document.getElementById("plans-list");
  if (!box) return;
  box.innerHTML = "";
  cachedPlans.forEach((p) => {
    const picked = p.id === selectedPlanId;
    const div = document.createElement("div");
    div.className = "card";
    div.style.cssText = `cursor:pointer; margin-bottom:10px; border:1.5px solid ${picked ? "var(--accent)" : "var(--glass-border)"}; background:${picked ? "var(--accent-soft)" : "var(--glass-2)"}; transition: border-color .2s, background .2s;`;
    div.innerHTML = `
      <div class="row-between">
        <div>
          <b>${escapeHtml(p.title)}</b> ${p.badge ? `<span style="background:var(--green); color:#0b0c0e; font-size:11px; padding:2px 8px; border-radius:99px; margin-left:6px; font-weight:700;">${escapeHtml(p.badge)}</span>` : ""}
          <div style="font-size:12px; color:var(--muted); margin-top:4px;">Доступ к ИИ-Автомеханику на ${escapeHtml(p.months)} мес.</div>
        </div>
        <div style="font-size:19px; font-weight:800; color:var(--accent);">${escapeHtml(p.price_rub)} ₽</div>
      </div>`;
    div.onclick = () => { selectedPlanId = p.id; renderPlansList(); };
    box.appendChild(div);
  });
}

async function startSubscriptionPayment() {
  const cb = document.getElementById("agree-terms-cb");
  if (!cb || !cb.checked) return alert("Поставьте галочку согласия с условиями оферты.");
  if (!state || !state.clientId) return alert("Ошибка сессии. Пожалуйста, войдите заново.");

  const btn = document.getElementById("pay-sub-btn");
  btn.disabled = true;
  btn.textContent = "Переход к оплате...";
  try {
    const data = await apiFetch("/create-yookassa-payment", {
      plan_id: selectedPlanId,
      return_url: "https://nik6837264807.github.io/creativavto/",
    });
    if (data.confirmation_url) { window.location.href = data.confirmation_url; return; }
    throw new Error("Не получена ссылка на оплату");
  } catch (e) { alert("Ошибка: " + e.message); }
  btn.disabled = false;
  btn.textContent = "💳 Оплатить подписку (ЮKassa)";
}

function openSubscriptionScreen() {
  forceShowPlans = true;
  switchTab(0);
  document.getElementById("ai-unlocked-area")?.classList.add("hidden");
  document.getElementById("ai-locked-area")?.classList.remove("hidden");
  loadSubscriptionPlans();
}

function openAiChat() {
  forceShowPlans = false;
  if (!isSubscriptionActive()) return applySubscriptionUi();
  document.getElementById("diagnost-home").classList.add("hidden");
  document.getElementById("diagnost-chat").classList.remove("hidden");
}

function closeAiChat() {
  forceShowPlans = false;
  document.getElementById("diagnost-chat").classList.add("hidden");
  document.getElementById("diagnost-home").classList.remove("hidden");
  document.getElementById("ai-answer-box").classList.add("hidden");
}

async function askAiMechanic() {
  if (!isSubscriptionActive()) return applySubscriptionUi();
  if (!state || !state.clientId) return alert("Ошибка сессии. Войдите заново.");

  const prompt = document.getElementById("ai-question").value.trim();
  if (!prompt) return;

  const btn = document.getElementById("ai-ask-btn");
  btn.disabled = true;
  btn.textContent = "Механик анализирует...";

  try {
    const data = await apiFetch("/ai-mechanic", { mode: "text", prompt, carModel: state.carModel });
    if (!data.reply) throw new Error("Сервер не прислал ответ");
    document.getElementById("ai-answer-text").textContent = data.reply;
    document.getElementById("ai-answer-box").classList.remove("hidden");
  } catch (e) { alert("Ошибка ИИ: " + e.message); }
  btn.disabled = false;
  btn.textContent = "Получить консультацию";
}

function resizeImageToBase64(file, maxSide = 1024) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let w = img.width, h = img.height;
        if (w > maxSide || h > maxSide) {
          if (w > h) { h = Math.round((h * maxSide) / w); w = maxSide; } 
          else { w = Math.round((w * maxSide) / h); h = maxSide; }
        }
        const canvas = document.createElement("canvas");
        canvas.width = w; canvas.height = h;
        canvas.getContext("2d").drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.7));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

async function handleDashboardPhoto(event) {
  if (!isSubscriptionActive()) { event.target.value = ""; return applySubscriptionUi(); }
  if (!state || !state.clientId) { event.target.value = ""; return alert("Ошибка сессии. Войдите заново."); }

  const file = event.target.files?.[0];
  if (!file) return;
  openAiChat();
  document.getElementById("ai-question").value = `Фото приборной панели (${state.carModel}): расшифровка горящих значков`;
  const btn = document.getElementById("ai-ask-btn");
  btn.disabled = true;
  btn.textContent = "Распознаю значки по фото...";

  try {
    const imageBase64 = await resizeImageToBase64(file, 1024);
    const data = await apiFetch("/ai-mechanic", { mode: "dashboard_vision", imageBase64, carModel: state.carModel });
    if (!data.reply) throw new Error("Сервер не прислал ответ");
    document.getElementById("ai-answer-text").textContent = data.reply;
    document.getElementById("ai-answer-box").classList.remove("hidden");
  } catch (e) { alert("Ошибка распознавания фото: " + e.message); }
  btn.disabled = false;
  btn.textContent = "Получить консультацию";
  event.target.value = "";
}

function bookFromAi() {
  document.getElementById("problem-input").value = document.getElementById("ai-question").value;
  switchTab(2);
}

// ==========================================
// ЧАСТЬ 3: ГАРАЖ, ЖУРНАЛ ТО, ЗАЯВКИ, УВЕДОМЛЕНИЯ, ПРОФИЛЬ, PUSH
// ==========================================

async function openGarageModal() {
  if (!state || !state.clientId) return alert("Ошибка сессии. Войдите заново.");
  document.getElementById("garage-modal").classList.remove("hidden");
  try {
    const q = window._fb.query(window._fb.collection(window._fb.db, "cars"), window._fb.where("client_id", "==", state.clientId));
    const snap = await window._fb.getDocs(q);
    const cars = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const list = document.getElementById("garage-list");
    list.innerHTML = "";

    cars.forEach((car) => {
      const active = car.id === state.activeCarId;
      const div = document.createElement("div");
      div.className = `card ${active ? "card-blue" : ""}`;
      const hint = active ? `<div style="font-size:11px; color:var(--accent); margin-top:4px;">Нажмите, чтобы изменить данные ⚙️</div>` : `<div style="font-size:11px; color:var(--muted); margin-top:4px;">Нажмите, чтобы выбрать это авто</div>`;
      div.innerHTML = `
        <div class="row-between">
          <div style="flex:1; cursor:pointer;" class="car-pick-area">
            <b>${escapeHtml(car.car_model)}</b> ${car.car_plate ? `(${escapeHtml(car.car_plate)})` : ""}
            <div style="font-size:12px; color:var(--muted); margin-top:4px;">Пробег: ${escapeHtml(car.current_mileage || 0)} км</div>
            ${hint}
          </div>
          <div style="display:flex; gap:6px;">
            <button class="icon-btn car-transfer-btn" title="Передать авто">📤</button>
            <button class="icon-btn car-delete-btn" title="Удалить авто" style="color:var(--red);">🗑️</button>
          </div>
        </div>`;
      div.querySelector(".car-pick-area").onclick = () => { if (active) openCarSettingsModal(); else selectCar(car); };
      div.querySelector(".car-transfer-btn").onclick = (e) => { e.stopPropagation(); transferCar(car.id, car.car_model); };
      div.querySelector(".car-delete-btn").onclick = (e) => { e.stopPropagation(); deleteCarFromGarage(car.id, car.car_model); };
      list.appendChild(div);
    });
  } catch (e) { console.error(e); }
}

function closeGarageModal() { document.getElementById("garage-modal").classList.add("hidden"); }

async function openCarSettingsModal() {
  if (!state || !state.clientId) return alert("Ошибка сессии. Войдите заново.");
  if (!state.activeCarId) return alert("Сначала выберите автомобиль в гараже.");
  document.getElementById("car-settings-modal").classList.remove("hidden");
  try {
    const snap = await window._fb.getDoc(window._fb.doc(window._fb.db, "cars", state.activeCarId));
    if (snap.exists()) {
      const c = snap.data();
      document.getElementById("cs-model").value = c.car_model || "";
      document.getElementById("cs-vin").value = c.vin || "";
      document.getElementById("cs-year").value = c.year || "";
      document.getElementById("cs-plate").value = c.car_plate || "";
      document.getElementById("cs-engine").value = c.engine_volume || "";
    }
  } catch (e) { console.error("Ошибка загрузки данных авто", e); }
}

function closeCarSettingsModal() { document.getElementById("car-settings-modal").classList.add("hidden"); }

async function saveCarSettings() {
  if (!state || !state.activeCarId) return;
  const model = document.getElementById("cs-model").value.trim();
  const vin = document.getElementById("cs-vin").value.trim().toUpperCase();
  const year = document.getElementById("cs-year").value.trim();
  const plate = document.getElementById("cs-plate").value.trim();
  const engine = document.getElementById("cs-engine").value.trim();

  if (!model || !vin || !year || !engine) return alert("Заполните обязательные поля: марка/модель, VIN, год, объём двигателя.");
  if (vin.length !== 17) return alert("VIN должен содержать ровно 17 символов.");

    try {
    await window._fb.updateDoc(window._fb.doc(window._fb.db, "cars", state.activeCarId), { car_model: model, vin, year, car_plate: plate, engine_volume: engine });
    saveSession({ carModel: model, carVin: vin, carYear: year, carPlate: plate, carEngine: engine });
    // Upsert в глобальную базу vehicles
    await upsertVehicleFromCar({ car_model: model, vin, year, car_plate: plate, engine_volume: engine });
    updateHeaderCar();
    closeCarSettingsModal();
    openGarageModal();
    alert("Данные автомобиля сохранены ✅");
  } catch (e) { alert("Ошибка сохранения: " + e.message); }
}

function selectCar(car) {
  saveSession({ activeCarId: car.id, carModel: car.car_model, carPlate: car.car_plate, carVin: car.vin || "", carYear: car.year || "", carEngine: car.engine_volume || "" });
  closeGarageModal();
  loadServiceBook();
}

async function upsertVehicleFromCar(car) {
  // Upsert в глобальную базу vehicles по VIN (если VIN есть)
  const vin = String(car.vin || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 17);
  if (!vin || !state?.clientId) return;
  const fb = window._fb;
  try {
    const ref = fb.doc(fb.db, "vehicles", vin);
    const nowIso = new Date().toISOString();
    const existing = await fb.getDoc(ref);
    const base = existing.exists() ? existing.data() : {};
    await fb.setDoc(ref, {
      vin,
      car_plate: car.car_plate || base.car_plate || "",
      car_model: car.car_model || base.car_model || "",
      year: car.year || base.year || "",
      engine_volume: car.engine_volume || base.engine_volume || "",
      owner_client_id: state.clientId,
      created_at: base.created_at || nowIso,
      updated_at: nowIso,
    }, { merge: true });
  } catch (e) { console.warn("vehicles upsert failed", e); }
}

async function addCarToGarage() {
  if (!state || !state.clientId) return alert("Ошибка сессии. Войдите заново.");
  const model = document.getElementById("new-car-model").value.trim();
  const vin = (document.getElementById("new-car-vin")?.value || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 17);
  const year = (document.getElementById("new-car-year")?.value || "").trim();
  if (!model) return alert("Введите марку и модель");

  try {
    const carRef = await window._fb.addDoc(window._fb.collection(window._fb.db, "cars"), {
      client_id: state.clientId, car_model: model, car_plate: "",
      current_mileage: 0, vin, year, engine_volume: ""
    });
    document.getElementById("new-car-model").value = "";
    const vinEl = document.getElementById("new-car-vin"); if (vinEl) vinEl.value = "";
    const yearEl = document.getElementById("new-car-year"); if (yearEl) yearEl.value = "";

    const createdCar = { id: carRef.id, car_model: model, car_plate: "", current_mileage: 0, vin, year, engine_volume: "" };
    await upsertVehicleFromCar(createdCar);
    selectCar(createdCar);
  } catch (e) { alert("Ошибка добавления авто: " + e.message); }
}

async function deleteCarFromGarage(carId, carModel) {
  if (!state || !state.clientId) return alert("Ошибка сессии. Войдите заново.");
  if (!carId) return;
  if (!confirm(`Удалить авто «${carModel}» из гаража?\n\nИстория ТО и записи по VIN останутся в базе, но авто исчезнет из гаража.`)) return;

  try {
    await window._fb.deleteDoc(window._fb.doc(window._fb.db, "cars", carId));

    // Если удалили активное авто — переключаемся на другое или очищаем
        if (state.activeCarId === carId) {
      const q = window._fb.query(
        window._fb.collection(window._fb.db, "cars"),
        window._fb.where("client_id", "==", state.clientId)
      );
      const snap = await window._fb.getDocs(q);
      const remaining = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      if (remaining.length > 0) {
        selectCar(remaining[0]);
      } else {
        saveSession({ activeCarId: "", carModel: "", carPlate: "", carVin: "", carYear: "", carEngine: "" });
        loadServiceBook();
      }
    }
    closeGarageModal();
    alert("Автомобиль удалён из гаража.");
  } catch (e) {
    alert("Ошибка удаления: " + e.message);
  }
}

async function transferCar(carId, carModel) {
  if (!state || !state.clientId) return alert("Ошибка сессии. Войдите заново.");
  const targetPhone = prompt(`Передача авто «${carModel}».\nВведите телефон нового владельца:`);
  if (!targetPhone) return;
  if (!confirm(`Передать «${carModel}» вместе со всей сервисной книжкой? Отменить это нельзя.`)) return;

  try {
    await apiFetch("/transfer-car", { car_id: carId, phone: targetPhone.trim() });
    alert("Авто передано.");

    if (state.activeCarId === carId) {
      const newCarsQ = window._fb.query(window._fb.collection(window._fb.db, "cars"), window._fb.where("client_id", "==", state.clientId));
      const newCarsSnap = await window._fb.getDocs(newCarsQ);
      const newCars = newCarsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      if (newCars.length > 0) selectCar(newCars[0]);
      else { saveSession({ activeCarId: "", carModel: "", carPlate: "", carVin: "", carYear: "", carEngine: "" }); loadServiceBook(); }
    } else { openGarageModal(); }
  } catch (e) { alert("Ошибка передачи: " + e.message); }
}

// ==========================================
// 5. СЕРВИСНАЯ КНИЖКА (ЖУРНАЛ ТО)
// ==========================================

async function loadServiceBook() {
  if (!state || !state.clientId) return;
  const list = document.getElementById("records-list");
  list.innerHTML = `<div style="color:var(--muted); padding:8px 0;">Загрузка...</div>`;

    try {
    const fb = window._fb;
    let records = [];

    if (state.activeCarId) {
      const carSnap = await fb.getDoc(fb.doc(fb.db, "cars", state.activeCarId));
      let carVin = state.carVin || "";
      if (carSnap.exists()) {
        const c = carSnap.data();
        document.getElementById("mileage-input").value = c.current_mileage || 0;
        carVin = (c.vin || carVin || "").toUpperCase();
      }

      // 1) Записи по car_id + client_id
      const q1 = fb.query(fb.collection(fb.db, "service_records"), fb.where("car_id", "==", state.activeCarId), fb.where("client_id", "==", state.clientId));
      const snap1 = await fb.getDocs(q1);
      records = snap1.docs.map((d) => ({ id: d.id, ...d.data() }));

      // 2) Если есть VIN — добираем записи по VIN (история ТО «за машиной»)
      if (carVin) {
        try {
          const q2 = fb.query(fb.collection(fb.db, "service_records"), fb.where("vin", "==", carVin));
          const snap2 = await fb.getDocs(q2);
          const byVin = snap2.docs.map((d) => ({ id: d.id, ...d.data() }));
          const seen = new Set(records.map(r => r.id));
          byVin.forEach(r => { if (!seen.has(r.id)) records.push(r); });
        } catch (e2) { console.warn("vin query failed", e2); }
      }
    } else {
      const q = fb.query(fb.collection(fb.db, "service_records"), fb.where("client_id", "==", state.clientId));
      const snap = await fb.getDocs(q);
      records = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    }

    records.sort((a, b) => (a.record_date < b.record_date ? 1 : -1));

    list.innerHTML = "";
    if (records.length === 0) { list.innerHTML = `<div style="color:var(--muted); padding:8px 0;">Записей пока нет</div>`; return; }

    records.forEach((rec) => {
      const div = document.createElement("div");
      div.className = `card ${rec.is_official ? "card-green" : ""}`;
      div.innerHTML = `
        <div class="row-between">
          <b style="color:${rec.is_official ? "var(--green)" : "var(--text)"}">${rec.is_official ? "✅ Запись СТО CreativAvto" : "Личная заметка"}</b>
          ${!rec.is_official ? `<button class="icon-btn" style="color:var(--red); font-size:15px;" aria-label="Удалить запись" onclick="deleteRecord('${escapeHtml(rec.id)}')">🗑️</button>` : "🔒"}
        </div>
        <div style="font-size:12px; color:var(--muted); margin:6px 0;">Дата: ${escapeHtml(rec.record_date)} · Пробег: ${escapeHtml(rec.mileage)} км</div>
        <div class="pre-text">${escapeHtml(rec.description)}</div>`;
      list.appendChild(div);
    });
  } catch (e) { list.innerHTML = `<div style="color:var(--red);">Ошибка загрузки: ${escapeHtml(e.message)}</div>`; }
}

function escapeHtml(str) {
  return String(str == null ? "" : str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

async function exportServiceBookPdf() {
  if (!state || !state.clientId) return alert("Ошибка сессии. Войдите заново.");
  // Окно открываем СРАЗУ по нажатию: после ожидания Safari на iPhone его блокирует
  const w = window.open("", "_blank");
  if (!w) return alert("Разрешите открытие всплывающего окна для сохранения PDF");
  w.document.write("<p style='font-family:Arial;padding:24px'>Готовим сервисную книжку…</p>");

  try {
    const fb = window._fb;
        let records = [];
    if (state.activeCarId) {
      const q1 = fb.query(fb.collection(fb.db, "service_records"), fb.where("car_id", "==", state.activeCarId), fb.where("client_id", "==", state.clientId));
      const snap1 = await fb.getDocs(q1);
      records = snap1.docs.map((d) => ({ id: d.id, ...d.data() }));
      const vin = (state.carVin || "").toUpperCase();
      if (vin) {
        try {
          const q2 = fb.query(fb.collection(fb.db, "service_records"), fb.where("vin", "==", vin));
          const snap2 = await fb.getDocs(q2);
          const seen = new Set(records.map(r => r.id));
          snap2.docs.forEach(d => {
            const r = { id: d.id, ...d.data() };
            if (!seen.has(r.id)) records.push(r);
          });
        } catch (_) {}
      }
    } else {
      const q = fb.query(fb.collection(fb.db, "service_records"), fb.where("client_id", "==", state.clientId));
      const snap = await fb.getDocs(q);
      records = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    }
    records.sort((a, b) => (a.record_date < b.record_date ? 1 : -1));

    const tableRows = records.length ? records.map((r) => `<tr><td>${escapeHtml(r.record_date)}</td><td>${escapeHtml(r.mileage)} км</td><td>${r.is_official ? "СТО CreativAvto" : "Личная запись"}</td><td>${escapeHtml(r.description).replace(/\n/g, "<br>")}</td></tr>`).join("") : `<tr><td colspan="4">Записей в сервисной книжке пока нет</td></tr>`;

    w.document.open();
    w.document.write(`<!DOCTYPE html><html lang="ru"><head><meta charset="UTF-8"><title>Сервисная книжка — ${escapeHtml(state.carModel)}</title><style>body{font-family:Arial,sans-serif;padding:24px;color:#111}h1{font-size:20px;margin-bottom:4px}p{color:#444;margin-top:0}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #ccc;padding:8px;text-align:left;font-size:13px}th{background:#f3f4f6}</style></head><body><h1>Электронная сервисная книжка — CreativAvto Тамбов</h1><p><b>Владелец:</b> ${escapeHtml(state.name)} (${escapeHtml(state.phone)}) | <b>Автомобиль:</b> ${escapeHtml(state.carModel)} ${escapeHtml(state.carPlate || "")}</p><table><thead><tr><th>Дата</th><th>Пробег</th><th>Источник</th><th>Выполненные работы</th></tr></thead><tbody>${tableRows}</tbody></table><script>window.onload=function(){window.print();};<\/script></body></html>`);
    w.document.close();
  } catch (e) {
    try { w.close(); } catch (_) {}
    alert("Ошибка экспорта: " + e.message);
  }
}

async function saveMileage() {
  if (!state || !state.clientId) return alert("Ошибка сессии. Войдите заново.");
  if (!state.activeCarId) return alert("Сначала выберите автомобиль в гараже.");
  const m = parseInt(document.getElementById("mileage-input").value, 10);
  if (!Number.isFinite(m) || m < 0 || m > 3000000) return alert("Введите пробег числом, например 125000");
  try {
    await window._fb.updateDoc(window._fb.doc(window._fb.db, "cars", state.activeCarId), { current_mileage: m });
    alert("Пробег сохранён.");
  } catch (e) { alert("Ошибка сохранения пробега: " + e.message); }
}

async function deleteRecord(id) {
  try {
    await window._fb.deleteDoc(window._fb.doc(window._fb.db, "service_records", id));
    loadServiceBook();
  } catch (e) { alert("Ошибка удаления: " + e.message); }
}

// ==========================================
// 6. ЗАЯВКИ И СТО
// ==========================================

async function createAppointment() {
  if (!state || !state.clientId) return alert("Ошибка сессии. Войдите заново.");
  if (!state.activeCarId) return alert("Сначала добавьте автомобиль в гараже (нажмите на шапку «🚗 Выбрать авто»).");
  const problem = document.getElementById("problem-input").value.trim();
  if (!problem) return alert("Опишите проблему");

  try {
                await window._fb.addDoc(window._fb.collection(window._fb.db, "appointments"), {
      client_id: state.clientId,
      car_id: state.activeCarId || null,
      vin: (state.carVin || "").toUpperCase(),
      client_name: state.name,
      car_model: state.carModel,
      car_plate: state.carPlate,
      client_phone: state.phone,
      problem_description: problem,
      status: "Ожидает ответа мастера",
      visit_date: "",
      visit_time: "",
      repair_duration_min: 0,
      master_comment: "",
      created_at: new Date().toISOString()
    });
    document.getElementById("problem-input").value = "";
    alert("Заявка отправлена мастеру!");
    loadAppointments();
  } catch (e) { alert("Ошибка отправки заявки: " + e.message); }
}

function toggleArchive(arch) {
  showArchive = arch;
  document.getElementById("chip-current").classList.toggle("active", !arch);
  document.getElementById("chip-archive").classList.toggle("active", arch);
  loadAppointments();
}

async function loadAppointments() {
  if (!state || !state.clientId) return;
  const list = document.getElementById("appointments-list");
  list.innerHTML = `<div style="color:var(--muted); padding:8px 0;">Загрузка...</div>`;

  try {
    const q = window._fb.query(window._fb.collection(window._fb.db, "appointments"), window._fb.where("client_id", "==", state.clientId));
    const snap = await window._fb.getDocs(q);
    const apps = snap.docs.map((d) => ({ id: d.id, ...d.data() })).reverse();
    const filtered = apps.filter((a) => { const done = a.status === "Готово" || a.status === "Отменено клиентом"; return showArchive ? done : !done; });

    list.innerHTML = filtered.length ? "" : `<div style="color:var(--muted); padding:12px 0;">Список пуст</div>`;

    filtered.forEach((a) => {
      const cancelled = a.status === "Отменено клиентом";
      const cls = a.status === "Готово" ? "card-green" : cancelled ? "card-red" : "";
      const div = document.createElement("div");
      div.className = `card ${cls}`;
      div.innerHTML = `
        <b>Авто: ${escapeHtml(a.car_model)}</b>
        <div style="margin:6px 0; color:var(--text-soft); font-size:14px;">Жалоба: ${escapeHtml(a.problem_description)}</div>
        ${a.visit_date ? `<div style="color:var(--accent); font-weight:700; font-size:14px;">📅 Назначен визит: ${escapeHtml(a.visit_date)} в ${escapeHtml(a.visit_time || "")}</div>` : ""}
        ${a.master_comment ? `<div style="color:var(--green); font-weight:600; font-size:14px; margin-top:4px;">💬 Ответ мастера: ${escapeHtml(a.master_comment)}</div>` : ""}
        <div style="margin-top:8px; font-weight:700; color:${cancelled ? "var(--red)" : "var(--accent)"}">Статус: ${escapeHtml(a.status)}</div>
        ${a.status !== "Готово" && !cancelled ? `<button class="btn btn-danger" style="margin-top:10px; padding:10px;" onclick="cancelAppointment('${a.id}')">Отменить заявку</button>` : ""}`;
      list.appendChild(div);
    });
  } catch (e) { list.innerHTML = `<div style="color:var(--red);">Ошибка загрузки: ${escapeHtml(e.message)}</div>`; }
}

async function cancelAppointment(id) {
  try {
    await window._fb.updateDoc(window._fb.doc(window._fb.db, "appointments", id), { status: "Отменено клиентом" });
    loadAppointments();
  } catch (e) { alert("Ошибка отмены: " + e.message); }
}

function openMap() {
  const addr = document.getElementById("sto-address-link").textContent.replace("📍 ", "");
  window.open("https://yandex.ru/maps/?text=" + encodeURIComponent(addr), "_blank");
}

// ==========================================
// 7. УВЕДОМЛЕНИЯ
// ==========================================

async function loadMessages() {
  if (!state || !state.clientId) return;
  const list = document.getElementById("messages-list");
  list.innerHTML = `<div style="color:var(--muted); padding:8px 0;">Загрузка...</div>`;

  try {
    const q = window._fb.query(window._fb.collection(window._fb.db, "master_messages"), window._fb.where("client_id", "==", state.clientId));
    const snap = await window._fb.getDocs(q);
    const msgs = snap.docs.map((d) => ({ id: d.id, ...d.data() })).reverse();

    list.innerHTML = msgs.length ? "" : `<div style="color:var(--muted);">Новых уведомлений от мастера Николая пока нет</div>`;
    msgs.forEach((m) => {
      const div = document.createElement("div");
      div.className = "card card-blue";
      div.innerHTML = `<div style="font-size:12px; font-weight:700; color:var(--accent); margin-bottom:6px;">✉️ Мастер Николай</div><div class="pre-text">${escapeHtml(m.message_text)}</div>`;
      list.appendChild(div);
    });
  } catch (e) { list.innerHTML = `<div style="color:var(--red);">Ошибка загрузки: ${escapeHtml(e.message)}</div>`; }
}

// ==========================================
// 8. НАСТРОЙКИ И ПРОФИЛЬ
// ==========================================

async function saveProfile() {
  if (!state || !state.clientId) return alert("Ошибка сессии. Войдите заново.");
  const phoneEl = document.getElementById("set-phone");
  if (!phoneEl) return;
  const newPhone = phoneEl.value.trim();
  if (newPhone.replace(/\D/g, "").length < 10) return alert("Введите корректный номер телефона");

  try {
    await window._fb.updateDoc(window._fb.doc(window._fb.db, "clients", state.clientId), {
      phone: newPhone
    });
    saveSession({ phone: newPhone });
    alert("Номер телефона обновлён ✅");
  } catch (e) {
    alert("Ошибка сохранения: " + e.message);
  }
}

async function logout() {
  try {
    // Отписываемся от push-уведомлений (getRegistration не зависает, в отличие от .ready)
    const reg = navigator.serviceWorker ? await navigator.serviceWorker.getRegistration() : null;
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) await sub.unsubscribe();
    // Удаляем сохранённую подписку, пока мы ещё авторизованы
    if (state && state.clientId) {
      await apiFetch("/update-push-subscription", { push_subscription: null });
    }
  } catch (e) { console.error("logout/push:", e); }

  try { await window._fb.auth.signOut(); } catch (e) { console.error("logout/signOut:", e); }

  localStorage.removeItem("creativavto_session");
  localStorage.removeItem("creativavto_session_id");
  location.reload();
}

// ==========================================
// 9. ИНИЦИАЛИЗАЦИЯ ПРИЛОЖЕНИЯ
// ==========================================

async function initApp() {
  if (!window._fb) {
    alert("Не удалось загрузить службы приложения. Проверьте интернет и обновите страницу.");
    return;
  }
  // Старые сессии без подтверждённого входа не пускаем: пусть войдут заново
    await window._fb.auth.authStateReady();
  const cu = window._fb.auth.currentUser;
  if (!state || !cu || cu.uid !== state.clientId) {
    localStorage.removeItem("creativavto_session");
    localStorage.removeItem("creativavto_session_id");
    state = null;
    return; // остаётся экран входа
  }

  // 👇 ПРОВЕРЯЕМ session_id
  try {
    const docSnap = await window._fb.getDoc(window._fb.doc(window._fb.db, "clients", state.clientId));
    if (docSnap.exists()) {
      const serverSessionId = docSnap.data().session_id;
      const localSessionId = localStorage.getItem("creativavto_session_id");
      if (serverSessionId && localSessionId && serverSessionId !== localSessionId) {
        // Кто-то вошел с другого устройства — разлогиниваем
        alert("Вы вошли в аккаунт с другого устройства. Текущая сессия завершена.");
        localStorage.removeItem("creativavto_session");
        localStorage.removeItem("creativavto_session_id");
        state = null;
        location.reload();
        return;
      }
    }
  } catch (e) { console.error("Session check error:", e); }

    // Подтягиваем VIN/год/объём активного авто, если в сессии их нет (старые сессии)
  if (state && state.activeCarId && !state.carVin) {
    try {
      const carSnap = await window._fb.getDoc(window._fb.doc(window._fb.db, "cars", state.activeCarId));
      if (carSnap.exists()) {
        const c = carSnap.data();
        saveSession({
          carModel: c.car_model || state.carModel || "",
          carPlate: c.car_plate || state.carPlate || "",
          carVin: c.vin || "",
          carYear: c.year || "",
          carEngine: c.engine_volume || "",
        });
      }
    } catch (_) {}
  }

  document.getElementById("auth-screen").classList.add("hidden");
  document.getElementById("app-shell").classList.remove("hidden");
    updateHeaderCar();
  refreshSubscriptionStatus();
  loadNextToUnread();

  try {
    const params = new URLSearchParams(location.search);
    const tabParam = params.get("tab");
    if (tabParam !== null && [0, 1, 2, 3].includes(Number(tabParam))) { setTimeout(() => switchTab(Number(tabParam)), 200); }
  } catch (_) {}

  try {
    const docSnap = await window._fb.getDoc(window._fb.doc(window._fb.db, "service_info", "1"));
    if (docSnap.exists()) {
  const info = docSnap.data();
  document.getElementById("sto-address-link").textContent = `📍 ${info.address}`;
  const phoneEl = document.getElementById("sto-phone-link");
  phoneEl.textContent = `📞 Мастер Николай: ${info.phone}`;
  phoneEl.href = `tel:${info.phone}`;

  const sosService = document.getElementById("sos-service-btn");
  if (sosService && info.sos_service_phone) sosService.href = "tel:" + String(info.sos_service_phone).replace(/[^\d+]/g, "");
  const sosEvac = document.getElementById("sos-evac-btn");
  if (sosEvac && info.sos_evac_phone) sosEvac.href = "tel:" + String(info.sos_evac_phone).replace(/[^\d+]/g, "");
}
  } catch (e) { console.error("Ошибка загрузки контактов СТО", e); }
}

if (state && state.clientId) initApp();

function getAppLinks() {
  const androidUrl = "https://github.com/nik6837264807/creativavto/releases/download/v1.0/app-client-debug.apk";
  const iphoneUrl = "https://nik6837264807.github.io/creativavto/";
  return { androidUrl, iphoneUrl };
}

function openShareModal() {
  const { androidUrl, iphoneUrl } = getAppLinks();
  const qrBase = "https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=";
  document.getElementById("qr-android-img").src = qrBase + encodeURIComponent(androidUrl);
  document.getElementById("qr-iphone-img").src = qrBase + encodeURIComponent(iphoneUrl);
  document.getElementById("share-modal").classList.remove("hidden");
}

function closeShareModal() {
  document.getElementById("share-modal").classList.add("hidden");
}

async function shareBothLinks() {
  const { androidUrl, iphoneUrl } = getAppLinks();
  const text = "Установи приложение автосервиса CreativAvto (Тамбов):\n\n🤖 Для Android (скачать APK):\n" + androidUrl + "\n\n🍎 Для iPhone (открыть в Safari → На экран «Домой»):\n" + iphoneUrl;
  if (navigator.share) { try { await navigator.share({ title: "CreativAvto Тамбов", text: text }); } catch (_) {} } 
  else if (navigator.clipboard) { await navigator.clipboard.writeText(text); alert("Обе ссылки скопированы в буфер обмена!"); } 
  else { prompt("Скопируйте ссылки:", text); }
}

// ==========================================
// 11. ПРАЙС НА РЕМОНТ (ОТКРЫТИЕ САЙТА)
// ==========================================

function openStaticPrice() {
  if (!state || !state.carModel) {
    return alert("Пожалуйста, выберите автомобиль в гараже.");
  }

  // Ссылка на твой сайт с прайсом
  const baseUrl = "https://nik6837264807.github.io/creativavto-price/"; 
  
  // Берем марку (первое слово из названия) и год
  const parts = state.carModel.trim().split(" ");
  const brand = parts[0] || "";
  
  const params = new URLSearchParams({
    brand: brand,             // Например: "Audi"
    model: state.carModel,    // Например: "Audi A3"
    year: state.carYear || "" // Например: "2012"
  });
  
  // Открываем ссылку в новой вкладке
  const finalUrl = baseUrl + "?" + params.toString();
  window.open(finalUrl, "_blank");
}

// ==========================================
// 10. PUSH-УВЕДОМЛЕНИЯ
// ==========================================

const VAPID_PUBLIC_KEY = "BJ0jD8nkpFytm8fJexPJHb9IYvLzO--W0KkZv753ci6uXza880w_m5HQujvDCRauu-8FsQL2WUx3Gw2zy9_t2-I";

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

function syncPushButtonState() {
  const btn = document.getElementById("push-enable-btn");
  if (!btn || !("Notification" in window)) return;
  if (Notification.permission === "granted") btn.textContent = "✅ Уведомления включены";
}

async function enableIosPush() {
  if (!state || !state.clientId) return alert("Ошибка сессии. Войдите заново.");
  const btn = document.getElementById("push-enable-btn");
  if (isIos && !isStandalone) return alert("На iPhone сначала добавьте сайт на экран «Домой» (Safari → Поделиться → На экран «Домой»), затем откройте иконку с рабочего стола.");
  if (!("Notification" in window) || !("serviceWorker" in navigator)) return alert("Push-уведомления не поддерживаются этим браузером.");
  btn.disabled = true;
  btn.textContent = "Переподключение...";

  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") { alert("Разрешение на уведомления отклонено."); btn.disabled = false; btn.textContent = "Включить уведомления"; return; }
    const reg = await navigator.serviceWorker.ready;
    await reg.update();
    const oldSub = await reg.pushManager.getSubscription();
    if (oldSub) await oldSub.unsubscribe();
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) });
        // 👇 ОТПРАВЛЯЕМ ПОДПИСКУ НА СЕРВЕР (ВМЕСТО ПРЯМОЙ ЗАПИСИ В FIRESTORE)
    await apiFetch("/update-push-subscription", { push_subscription: JSON.stringify(sub.toJSON()) });
    btn.textContent = "✅ Уведомления включены";
    btn.disabled = false;
    alert("Подписка на уведомления обновлена!");
  } catch (e) { alert("Ошибка подписки: " + e.message); btn.disabled = false; btn.textContent = "Включить уведомления"; }
}
async function openForgotPassword() {
  const phone = prompt("Введите ваш номер телефона. Мастер Николай установит новый пароль и отправит его вам:");
  if (!phone || phone.trim().replace(/\D/g, "").length < 10) {
    return alert("Введите корректный номер телефона");
  }

  try {
    await apiFetch("/forgot-password", { phone: phone.trim() }, false);
    alert("Запрос отправлен мастеру. Он установит новый пароль и отправит его вам.");
  } catch (e) {
    alert("Ошибка: " + e.message);
  }
}
// ==========================================
// 12. ПОДДЕРЖКА (сообщение мастеру)
// ==========================================

function openSupportModal() {
  if (!state || !state.clientId) return alert("Ошибка сессии. Войдите заново.");
  const el = document.getElementById("support-text");
  if (el) el.value = "";
  document.getElementById("support-modal").classList.remove("hidden");
}

function closeSupportModal() {
  document.getElementById("support-modal").classList.add("hidden");
}

async function sendSupportMessage() {
  if (!state || !state.clientId) return alert("Ошибка сессии. Войдите заново.");
  const textEl = document.getElementById("support-text");
  const btn = document.getElementById("support-send-btn");
  const text = textEl.value.trim();
  if (!text) return alert("Введите текст сообщения");

  btn.disabled = true;
  btn.textContent = "Отправка...";

  try {
    // 1. Сохраняем сообщение в master_messages (как обычное сообщение клиенту)
    await window._fb.addDoc(window._fb.collection(window._fb.db, "master_messages"), {
      client_id: state.clientId,
      message_text: text,
    });

    // 2. Отправляем пуш мастеру
    try {
      await apiFetch("/send-push-to-master", {
        message_text: `💬 Поддержка от ${state.name || "Клиента"} (${state.phone || ""}): ${text}`,
      });
    } catch (_) {
      // пуш не ушёл — не критично, сообщение в базе есть
    }

    alert("Сообщение отправлено мастеру!");
    textEl.value = "";
    closeSupportModal();
  } catch (e) {
    alert("Ошибка: " + e.message);
  }

  btn.disabled = false;
  btn.textContent = "Отправить";
}

// ==========================================
// 13. СЛЕДУЮЩЕЕ ТО И SOS
// ==========================================

var nextToUnread = 0;

async function loadNextToUnread() {
  if (!state || !state.clientId) return;
  try {
    const fb = window._fb;
    const q = fb.query(fb.collection(fb.db, "master_messages"), fb.where("client_id", "==", state.clientId));
    const snap = await fb.getDocs(q);
    const msgs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    const estimates = msgs.filter(m => m.kind === 'shop_estimate');
    nextToUnread = estimates.filter(m => m.read_by_client !== true).length;
    const btn = document.getElementById("next-to-btn");
    if (btn) btn.classList.toggle("attention", nextToUnread > 0);
  } catch (e) { console.warn("loadNextToUnread", e); }
}

async function openNextTo() {
  if (!state || !state.clientId) return alert("Ошибка сессии. Войдите заново.");
  document.getElementById("next-to-modal").classList.remove("hidden");
  const list = document.getElementById("next-to-list");
  list.innerHTML = `<div style="color:var(--muted); padding:8px 0;">Загрузка...</div>`;
  try {
    const fb = window._fb;
    const q = fb.query(fb.collection(fb.db, "master_messages"), fb.where("client_id", "==", state.clientId));
    const snap = await fb.getDocs(q);
        const msgs = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .filter(m => m.kind === 'shop_estimate')
      .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));

    if (!msgs.length) {
      list.innerHTML = `<div style="color:var(--muted); padding:12px 0;">Пока нет смет от мастера.</div>`;
      return;
    }

    list.innerHTML = "";
    const unread = msgs.filter(m => m.read_by_client !== true);
    msgs.forEach(m => {
      const div = document.createElement("div");
      div.className = "card card-blue";
      div.innerHTML = `
        <div style="font-size:12px; font-weight:700; color:var(--accent); margin-bottom:6px;">📋 Смета от мастера</div>
        <div class="pre-text">${escapeHtml(m.message_text)}</div>
      `;
      list.appendChild(div);
    });

    for (const m of unread) {
      try {
        await window._fb.updateDoc(window._fb.doc(window._fb.db, "master_messages", m.id), { read_by_client: true });
      } catch (_) {}
    }

    nextToUnread = 0;
    document.getElementById("next-to-btn")?.classList.remove("attention");
  } catch (e) {
    list.innerHTML = `<div style="color:var(--red);">Ошибка загрузки: ${escapeHtml(e.message)}</div>`;
  }
}

function closeNextTo() {
  document.getElementById("next-to-modal").classList.add("hidden");
}

async function openSosModal() {
  document.getElementById("sos-modal").classList.remove("hidden");
  try {
    const snap = await window._fb.getDoc(window._fb.doc(window._fb.db, "service_info", "1"));
    if (snap.exists()) {
      const info = snap.data();
      const sosService = document.getElementById("sos-service-btn");
      if (sosService && info.sos_service_phone) sosService.href = "tel:" + String(info.sos_service_phone).replace(/[^\d+]/g, "");
      const sosEvac = document.getElementById("sos-evac-btn");
      if (sosEvac && info.sos_evac_phone) sosEvac.href = "tel:" + String(info.sos_evac_phone).replace(/[^\d+]/g, "");
    }
  } catch (_) {}
}

function closeSosModal() {
  document.getElementById("sos-modal").classList.add("hidden");
}
