// Поради завантажуються з data.json асинхронно (fetch + async/await) і фільтруються за темою без перезавантаження.
class TipsCatalog {
  static TIMEOUT_MS = 8000;

  constructor(root = document) {
    this.root = root;
    this.list = root.querySelector("[data-tips-list]");
    this.filters = root.querySelector("[data-tip-filters]");
    this.status = root.querySelector("[data-tips-status]");
    this.error = root.querySelector("[data-tips-error]");
    this.tips = [];
    this.active = "Усі";
  }

  init() {
    this.root.querySelector("[data-tips-retry]").addEventListener("click", () => this.load());
    this.filters.addEventListener("click", (event) => {
      const button = event.target.closest("[data-filter]");
      if (!button) return;
      this.active = button.dataset.filter;
      this.render();
    });
    this.load();
  }

  async load() {
    this.error.hidden = true;
    this.status.textContent = "Завантаження порад…";
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TipsCatalog.TIMEOUT_MS);
    try {
      const response = await fetch("data.json", { signal: controller.signal, cache: "no-cache" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      const tips = Array.isArray(data?.tips) ? data.tips : [];
      this.tips = tips.filter((tip) => typeof tip?.title === "string" && typeof tip?.text === "string" && typeof tip?.category === "string");
      if (!this.tips.length) throw new Error("no tips in data.json");
      this.renderFilters();
      this.render();
    } catch {
      this.tips = [];
      this.list.replaceChildren();
      this.filters.replaceChildren();
      this.status.textContent = "";
      this.error.hidden = false;
    } finally {
      clearTimeout(timer);
    }
  }

  renderFilters() {
    const topics = ["Усі", ...new Set(this.tips.map((tip) => tip.category))];
    this.filters.replaceChildren(...topics.map((topic) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.filter = topic;
      button.className = "btn-ghost aria-pressed:border-brand-700 aria-pressed:bg-brand-700 aria-pressed:text-white";
      button.textContent = topic;
      return button;
    }));
  }

  render() {
    this.filters.querySelectorAll("[data-filter]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.filter === this.active));
    });
    const visible = this.active === "Усі" ? this.tips : this.tips.filter((tip) => tip.category === this.active);
    this.list.replaceChildren(...visible.map((tip) => {
      const item = document.createElement("li");
      item.className = "card";
      const topic = document.createElement("p");
      topic.className = "text-sm font-bold uppercase tracking-wide text-brand-700 dark:text-brand-100";
      topic.textContent = tip.category;
      const title = document.createElement("h2");
      title.className = "mt-2 text-lg font-bold";
      title.textContent = tip.title;
      const text = document.createElement("p");
      text.className = "mt-2 text-slate-700 dark:text-slate-300";
      text.textContent = tip.text;
      item.append(topic, title, text);
      return item;
    }));
    this.status.textContent = `Показано порад: ${visible.length}${this.active === "Усі" ? "" : ` (тема «${this.active}»)`}.`;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  window.rbTips = new TipsCatalog();
  window.rbTips.init();
});
