// Планувальник бюджету: облік доходів і витрат, підсумок місяця, діаграми (Chart.js через CDN), localStorage.
// Суми зберігаються в копійках (цілі числа), щоб уникнути похибок дробових чисел: 0,1 + 0,2 ≠ 0,3.
class BudgetPlanner {
  static STORAGE_KEY = "rb.transactions.v1";
  static MAX_ITEMS = 1000;
  static MAX_AMOUNT_KOP = 10_000_000 * 100;
  static AMOUNT_RE = /^\d{1,8}(?:[.,]\d{1,2})?$/;
  static DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  static MIN_DATE = "2000-01-01";
  static NOTE_MAX = 80;
  // Запасні категорії, якщо data.json не завантажився: форма працює і без мережі.
  static FALLBACK_CATEGORIES = {
    income: ["Зарплата", "Стипендія", "Підробіток", "Подарунки", "Інше"],
    expense: ["Житло", "Продукти", "Транспорт", "Зв'язок та інтернет", "Навчання", "Здоров'я", "Розваги", "Одяг", "Інше"],
  };
  static COPY_RESET_MS = 2000;
  // Таблиця може виконати текст, що починається з цих символів, як формулу (CSV/formula injection).
  static FORMULA_START_RE = /^[=+\-@]/;
  static COLORS = ["#4338ca", "#0f766e", "#b45309", "#be123c", "#7c3aed", "#0369a1", "#4d7c0f", "#a21caf", "#475569"];

  constructor(root = document) {
    this.root = root;
    this.form = root.querySelector("[data-budget-form]");
    this.categorySelect = this.form.elements.category;
    this.monthFilter = root.querySelector("[data-month-filter]");
    this.tbody = root.querySelector("[data-transactions]");
    this.emptyList = root.querySelector("[data-empty-list]");
    this.status = root.querySelector("[data-budget-status]");
    this.clearButton = root.querySelector("[data-clear-all]");
    this.confirmButton = root.querySelector("[data-clear-confirm]");
    this.copyButton = root.querySelector("[data-copy]");
    this.copyLabel = this.copyButton?.textContent ?? "";
    this.copyTimer = 0;
    this.chartFallback = root.querySelector("[data-chart-fallback]");
    this.categories = BudgetPlanner.FALLBACK_CATEGORIES;
    this.demo = [];
    this.items = [];
    this.selectedMonth = "all";
    this.charts = {};
    this.money = new Intl.NumberFormat("uk-UA", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
    this.monthName = new Intl.DateTimeFormat("uk-UA", { month: "long", year: "numeric", timeZone: "UTC" });
    this.shortMonth = new Intl.DateTimeFormat("uk-UA", { month: "short", timeZone: "UTC" });
  }

  async init() {
    await this.loadReferenceData();
    this.items = this.loadItems();
    this.fillCategories();
    this.form.elements.date.value = this.today();
    this.form.elements.date.max = this.maxDate();
    this.form.elements.date.min = BudgetPlanner.MIN_DATE;
    this.selectedMonth = this.defaultMonth();
    this.bindEvents();
    this.render();
  }

  // ---------- дані ----------

  async loadReferenceData() {
    try {
      const response = await fetch("data.json", { cache: "no-cache" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (Array.isArray(data?.categories?.income) && Array.isArray(data?.categories?.expense)) this.categories = data.categories;
      if (Array.isArray(data?.demoTransactions)) this.demo = data.demoTransactions;
    } catch {
      this.announce("Довідник категорій не завантажився — використано вбудований список. Демо-дані недоступні.");
    }
  }

  loadItems() {
    let raw;
    try {
      raw = localStorage.getItem(BudgetPlanner.STORAGE_KEY);
    } catch {
      this.announce("Браузер не дозволяє зберігати дані: записи зникнуть після перезавантаження.");
      return [];
    }
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) throw new Error("not an array");
      const valid = parsed.filter((item) => this.isValidStored(item)).slice(0, BudgetPlanner.MAX_ITEMS);
      if (valid.length !== parsed.length) this.announce(`Пропущено пошкоджених записів: ${parsed.length - valid.length}.`);
      return valid;
    } catch {
      this.announce("Збережені дані пошкоджені й не можуть бути прочитані — почато з порожнього списку.");
      return [];
    }
  }

  // Дані з localStorage вважаються недовіреними: користувач або розширення могли їх змінити.
  isValidStored(item) {
    if (!item || typeof item !== "object") return false;
    const { id, type, category, amountKop, date, note } = item;
    return (
      typeof id === "string" && id.length > 0 && id.length <= 40 &&
      (type === "income" || type === "expense") &&
      typeof category === "string" && category.length > 0 && category.length <= 40 &&
      Number.isInteger(amountKop) && amountKop > 0 && amountKop <= BudgetPlanner.MAX_AMOUNT_KOP &&
      typeof date === "string" && BudgetPlanner.DATE_RE.test(date) && this.isRealDate(date) &&
      typeof note === "string" && note.length <= BudgetPlanner.NOTE_MAX
    );
  }

  saveItems() {
    try {
      localStorage.setItem(BudgetPlanner.STORAGE_KEY, JSON.stringify(this.items));
      return true;
    } catch {
      this.announce("Не вдалося зберегти: сховище браузера переповнене або недоступне.");
      return false;
    }
  }

  newId() {
    if (window.crypto?.randomUUID) return crypto.randomUUID();
    return `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  }

  // ---------- валідація ----------

  today() {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  maxDate() {
    const [year, month, day] = this.today().split("-");
    return `${Number(year) + 1}-${month}-${day}`;
  }

  isRealDate(text) {
    const [year, month, day] = text.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  }

  parseAmount(text) {
    const value = String(text ?? "").trim().replace(/\s+/g, "");
    if (!value) return { error: "Вкажіть суму." };
    if (!BudgetPlanner.AMOUNT_RE.test(value)) return { error: "Сума — це число з не більше ніж двома знаками після коми, напр. 250 або 99,50." };
    const [whole, fraction = ""] = value.replace(",", ".").split(".");
    const kop = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
    if (kop === 0) return { error: "Сума має бути більшою за 0." };
    if (kop > BudgetPlanner.MAX_AMOUNT_KOP) return { error: "Максимум 10 000 000 ₴ за одну операцію." };
    return { kop };
  }

  validate() {
    const elements = this.form.elements;
    const type = elements.type.value;
    const errors = {};
    const amount = this.parseAmount(elements.amount.value);
    if (amount.error) errors.amount = amount.error;
    if (!this.categories[type]?.includes(elements.category.value)) errors.category = "Оберіть категорію зі списку.";
    const date = elements.date.value;
    if (!BudgetPlanner.DATE_RE.test(date) || !this.isRealDate(date)) errors.date = "Оберіть дату.";
    else if (date < BudgetPlanner.MIN_DATE || date > this.maxDate()) errors.date = `Дата має бути між 01.01.2000 і ${this.formatDate(this.maxDate())}.`;
    const note = elements.note.value.trim();
    if (note.length > BudgetPlanner.NOTE_MAX) errors.note = `Коментар — до ${BudgetPlanner.NOTE_MAX} символів.`;
    return { errors, value: { type, category: elements.category.value, amountKop: amount.kop, date, note } };
  }

  showErrors(errors) {
    for (const name of ["amount", "category", "date", "note"]) {
      const field = this.form.elements[name];
      const message = this.form.querySelector(`[data-error-for="${name}"]`);
      field.setAttribute("aria-invalid", String(Boolean(errors[name])));
      message.textContent = errors[name] || "";
      message.hidden = !errors[name];
    }
  }

  // ---------- дії ----------

  bindEvents() {
    this.form.addEventListener("submit", (event) => {
      event.preventDefault();
      this.addFromForm();
    });
    this.form.querySelectorAll('input[name="type"]').forEach((radio) => radio.addEventListener("change", () => this.fillCategories()));
    this.form.elements.amount.addEventListener("input", () => {
      if (this.form.elements.amount.getAttribute("aria-invalid") === "true") this.showErrors(this.validate().errors);
    });
    this.root.querySelector("[data-load-demo]").addEventListener("click", () => this.loadDemo());
    this.monthFilter.addEventListener("change", () => {
      this.selectedMonth = this.monthFilter.value;
      this.render();
    });
    this.tbody.addEventListener("click", (event) => {
      const button = event.target.closest("[data-delete]");
      if (button) this.remove(button.dataset.delete);
    });
    this.clearButton.addEventListener("click", () => this.toggleClearConfirm());
    this.confirmButton.addEventListener("click", () => this.clearAll());
    this.copyButton?.addEventListener("click", () => this.copyVisible());
    document.addEventListener("rb:themechange", () => this.renderCharts(this.visibleItems()));
  }

  fillCategories() {
    const type = this.form.elements.type.value;
    const previous = this.categorySelect.value;
    this.categorySelect.replaceChildren(...this.categories[type].map((name) => new Option(name, name)));
    if (this.categories[type].includes(previous)) this.categorySelect.value = previous;
  }

  addFromForm() {
    const { errors, value } = this.validate();
    this.showErrors(errors);
    const firstInvalid = ["amount", "category", "date", "note"].find((name) => errors[name]);
    if (firstInvalid) {
      this.form.elements[firstInvalid].focus();
      return;
    }
    if (this.items.length >= BudgetPlanner.MAX_ITEMS) {
      this.announce(`Досягнуто ліміту ${BudgetPlanner.MAX_ITEMS} операцій. Видаліть старі записи.`);
      return;
    }
    const item = { id: this.newId(), ...value };
    this.items.push(item);
    if (!this.saveItems()) {
      this.items.pop();
      return;
    }
    this.form.elements.amount.value = "";
    this.form.elements.note.value = "";
    this.selectedMonth = item.date.slice(0, 7);
    this.render();
    this.announce(`Додано: ${item.category}, ${this.formatMoney(item.amountKop)}, ${this.formatDate(item.date)}.`);
    this.form.elements.amount.focus();
  }

  loadDemo() {
    if (!this.demo.length) {
      this.announce("Демо-дані недоступні: файл data.json не завантажився.");
      return;
    }
    const signature = (t) => `${t.type}|${t.category}|${t.amountKop}|${t.date}|${t.note}`;
    const existing = new Set(this.items.map(signature));
    let added = 0;
    for (const demo of this.demo) {
      const item = { id: this.newId(), type: demo.type, category: demo.category, amountKop: Math.round(demo.amount * 100), date: demo.date, note: demo.note || "" };
      if (this.isValidStored(item) && !existing.has(signature(item)) && this.items.length < BudgetPlanner.MAX_ITEMS) {
        this.items.push(item);
        existing.add(signature(item));
        added += 1;
      }
    }
    this.saveItems();
    this.selectedMonth = this.defaultMonth();
    this.render();
    this.announce(added ? `Додано демо-операцій: ${added}.` : "Демо-дані вже завантажено.");
  }

  remove(id) {
    const index = this.items.findIndex((item) => item.id === id);
    if (index === -1) return;
    const [removed] = this.items.splice(index, 1);
    this.saveItems();
    const months = this.months();
    if (this.selectedMonth !== "all" && !months.includes(this.selectedMonth)) this.selectedMonth = this.defaultMonth();
    this.render();
    this.announce(`Видалено: ${removed.category}, ${this.formatMoney(removed.amountKop)}.`);
    const next = this.tbody.querySelector("[data-delete]");
    (next || this.root.querySelector("#list-title")).focus?.();
  }

  toggleClearConfirm() {
    const showing = !this.confirmButton.hidden;
    this.confirmButton.hidden = showing;
    this.clearButton.textContent = showing ? "Очистити все" : "Скасувати";
    if (!showing) this.confirmButton.focus();
  }

  clearAll() {
    const count = this.items.length;
    this.items = [];
    this.saveItems();
    this.toggleClearConfirm();
    this.selectedMonth = "all";
    this.render();
    this.announce(`Видалено всі операції (${count}).`);
    this.clearButton.focus();
  }

  // ---------- копіювання в буфер обміну ----------

  // Табуляція між колонками: при вставці в Excel / Google Таблиці кожне значення потрапляє у свою клітинку.
  cleanCell(text) {
    const flat = String(text).replace(/[\t\r\n]+/g, " ").trim();
    return BudgetPlanner.FORMULA_START_RE.test(flat) ? `'${flat}` : flat;
  }

  plainAmount(kop) {
    return (kop / 100).toFixed(2).replace(".", ",");
  }

  buildCopyText(list) {
    const { income, expense, balance, rate } = this.totals(list);
    const period = this.selectedMonth === "all" ? "Увесь час" : this.monthLabel(this.selectedMonth);
    const lines = [
      `Розумний бюджет — ${period}`,
      `Доходи\t${this.plainAmount(income)}`,
      `Витрати\t${this.plainAmount(expense)}`,
      `Баланс\t${this.plainAmount(balance)}`,
      `Заощаджено\t${rate === null ? "—" : `${rate} %`}`,
      "",
      ["Дата", "Тип", "Категорія", "Коментар", "Сума, ₴"].join("\t"),
    ];
    for (const t of list) {
      const signed = t.type === "income" ? t.amountKop : -t.amountKop;
      const cells = [this.formatDate(t.date), t.type === "income" ? "Дохід" : "Витрата", this.cleanCell(t.category), this.cleanCell(t.note), this.plainAmount(signed)];
      lines.push(cells.join("\t"));
    }
    return lines.join("\n");
  }

  async copyVisible() {
    const list = this.visibleItems();
    if (!list.length) return;
    const text = this.buildCopyText(list);
    let copied = false;
    if (navigator.clipboard?.writeText && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        copied = false; // браузер відмовив (немає дозволу або фокусу) — пробуємо запасний спосіб нижче
      }
    }
    if (!copied) copied = this.copyWithSelection(text);
    this.showCopyResult(copied, list.length);
  }

  // Запасний спосіб для HTTP-сторінок і старих браузерів: тимчасове поле + execCommand("copy").
  copyWithSelection(text) {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.setAttribute("aria-hidden", "true");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch {
      copied = false;
    }
    area.remove();
    this.copyButton.focus();
    return copied;
  }

  showCopyResult(copied, count) {
    clearTimeout(this.copyTimer);
    this.copyButton.textContent = copied ? "Скопійовано ✓" : "Не вдалося";
    this.announce(copied
      ? `Скопійовано операцій: ${count}. Вставте в таблицю або повідомлення.`
      : "Не вдалося скопіювати: браузер заборонив доступ до буфера обміну. Виділіть таблицю вручну й натисніть Ctrl+C.");
    this.copyTimer = setTimeout(() => {
      this.copyButton.textContent = this.copyLabel;
    }, BudgetPlanner.COPY_RESET_MS);
  }

  // ---------- розрахунки ----------

  months() {
    return [...new Set(this.items.map((item) => item.date.slice(0, 7)))].sort().reverse();
  }

  defaultMonth() {
    const current = this.today().slice(0, 7);
    const months = this.months();
    if (months.includes(current)) return current;
    return months[0] || "all";
  }

  visibleItems() {
    const list = this.selectedMonth === "all" ? this.items : this.items.filter((item) => item.date.startsWith(this.selectedMonth));
    return [...list].sort((a, b) => b.date.localeCompare(a.date));
  }

  totals(list) {
    const income = list.filter((t) => t.type === "income").reduce((sum, t) => sum + t.amountKop, 0);
    const expense = list.filter((t) => t.type === "expense").reduce((sum, t) => sum + t.amountKop, 0);
    const rate = income > 0 ? Math.round(((income - expense) / income) * 100) : null; // без доходу відсоток не визначений
    return { income, expense, balance: income - expense, rate };
  }

  expensesByCategory(list) {
    const groups = new Map();
    for (const t of list) {
      if (t.type === "expense") groups.set(t.category, (groups.get(t.category) || 0) + t.amountKop);
    }
    return [...groups.entries()].sort((a, b) => b[1] - a[1]);
  }

  // Шість місяців, що закінчуються обраним (або останнім наявним) місяцем.
  monthSeries() {
    const anchor = this.selectedMonth !== "all" ? this.selectedMonth : this.months()[0] || this.today().slice(0, 7);
    let [year, month] = anchor.split("-").map(Number);
    const keys = [];
    for (let i = 0; i < 6; i++) {
      keys.unshift(`${year}-${String(month).padStart(2, "0")}`);
      month -= 1;
      if (month === 0) {
        month = 12;
        year -= 1;
      }
    }
    return keys.map((key) => ({ key, ...this.totals(this.items.filter((t) => t.date.startsWith(key))) }));
  }

  // ---------- відображення ----------

  formatMoney(kop) {
    const sign = kop < 0 ? "−" : "";
    return `${sign}${this.money.format(Math.abs(kop) / 100)} ₴`;
  }

  formatDate(iso) {
    const [year, month, day] = iso.split("-");
    return `${day}.${month}.${year}`;
  }

  monthLabel(key) {
    const [year, month] = key.split("-").map(Number);
    return this.monthName.format(new Date(Date.UTC(year, month - 1, 1)));
  }

  announce(text) {
    if (this.status) this.status.textContent = text;
  }

  render() {
    this.renderMonthFilter();
    const list = this.visibleItems();
    this.renderSummary(this.totals(list));
    this.renderTable(list);
    this.renderCharts(list);
  }

  renderMonthFilter() {
    const options = [new Option("Увесь час", "all"), ...this.months().map((key) => new Option(this.monthLabel(key), key))];
    this.monthFilter.replaceChildren(...options);
    this.monthFilter.value = this.selectedMonth;
  }

  renderSummary({ income, expense, balance, rate }) {
    this.root.querySelector('[data-total="income"]').textContent = this.formatMoney(income);
    this.root.querySelector('[data-total="expense"]').textContent = this.formatMoney(expense);
    this.root.querySelector('[data-total="balance"]').textContent = this.formatMoney(balance);
    this.root.querySelector('[data-total="rate"]').textContent = rate === null ? "—" : `${rate} %`;
  }

  // Дані користувача виводяться лише через textContent — жоден запис не може вставити HTML у сторінку (XSS).
  renderTable(list) {
    const rows = list.map((t) => {
      const row = document.createElement("tr");
      row.className = "border-b border-slate-100 dark:border-slate-700";
      const cells = [this.formatDate(t.date), t.category, t.note || "—", `${t.type === "income" ? "+" : "−"}${this.formatMoney(t.amountKop)}`];
      cells.forEach((text, index) => {
        const cell = document.createElement("td");
        cell.className = index === 3 ? `py-2 pr-3 text-right font-semibold ${t.type === "income" ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}` : "py-2 pr-3";
        cell.textContent = text;
        row.append(cell);
      });
      const actions = document.createElement("td");
      actions.className = "py-1 text-right";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl text-slate-600 hover:bg-rose-50 hover:text-rose-700 dark:text-slate-300 dark:hover:bg-rose-950";
      button.dataset.delete = t.id;
      button.setAttribute("aria-label", `Видалити: ${t.category}, ${this.formatMoney(t.amountKop)}, ${this.formatDate(t.date)}`);
      button.textContent = "✕";
      actions.append(button);
      row.append(actions);
      return row;
    });
    this.tbody.replaceChildren(...rows);
    this.emptyList.hidden = rows.length > 0;
    this.clearButton.disabled = this.items.length === 0;
    if (this.copyButton) this.copyButton.disabled = list.length === 0;
  }

  chartTheme() {
    const dark = document.documentElement.classList.contains("dark");
    return { text: dark ? "#e2e8f0" : "#334155", grid: dark ? "rgba(148,163,184,.25)" : "rgba(100,116,139,.2)" };
  }

  renderCharts(list) {
    const byCategory = this.expensesByCategory(list);
    this.root.querySelector('[data-chart-empty="categories"]').hidden = byCategory.length > 0;
    if (typeof window.Chart !== "function") {
      this.renderChartFallback(byCategory);
      return;
    }
    const { text, grid } = this.chartTheme();
    const series = this.monthSeries();
    const categoryData = {
      labels: byCategory.map(([name]) => name),
      datasets: [{ data: byCategory.map(([, kop]) => kop / 100), backgroundColor: byCategory.map((_, i) => BudgetPlanner.COLORS[i % BudgetPlanner.COLORS.length]), borderWidth: 0 }],
    };
    const monthData = {
      labels: series.map((s) => this.shortMonth.format(new Date(`${s.key}-01T00:00:00Z`))),
      datasets: [
        { label: "Доходи", data: series.map((s) => s.income / 100), backgroundColor: "#0f766e" },
        { label: "Витрати", data: series.map((s) => s.expense / 100), backgroundColor: "#be123c" },
      ],
    };
    const legend = { labels: { color: text, boxWidth: 14 } };
    const tooltip = { callbacks: { label: (ctx) => `${ctx.dataset.label || ctx.label}: ${this.money.format(ctx.parsed.y ?? ctx.parsed)} ₴` } };
    this.drawChart("categories", { type: "doughnut", data: categoryData, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { ...legend, position: "bottom" }, tooltip } } });
    this.drawChart("months", {
      type: "bar",
      data: monthData,
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend, tooltip },
        scales: { x: { ticks: { color: text }, grid: { color: grid } }, y: { beginAtZero: true, ticks: { color: text }, grid: { color: grid } } },
      },
    });
  }

  drawChart(name, config) {
    if (this.charts[name]) {
      this.charts[name].data = config.data;
      this.charts[name].options = config.options;
      this.charts[name].update();
      return;
    }
    const canvas = this.root.querySelector(`[data-chart="${name}"]`);
    this.charts[name] = new window.Chart(canvas, config);
  }

  // Без Chart.js (CDN недоступний) — та сама інформація текстом.
  renderChartFallback(byCategory) {
    this.chartFallback.hidden = false;
    const list = this.chartFallback.querySelector("[data-fallback-list]");
    list.replaceChildren(...byCategory.map(([name, kop]) => {
      const item = document.createElement("li");
      item.textContent = `${name}: ${this.formatMoney(kop)}`;
      return item;
    }));
  }
}

document.addEventListener("DOMContentLoaded", () => {
  window.rbBudget = new BudgetPlanner();
  window.rbBudget.init();
});
