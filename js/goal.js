// Калькулятор фінансової цілі. Щомісячна капіталізація: залишок × (1 + r) + внесок, де r = річна ставка / 12.
class SavingsGoalCalculator {
  static MAX_MONTHS = 600; // 50 років — далі прогноз втрачає сенс
  static NUMBER_RE = /^\d{1,9}(?:[.,]\d{1,2})?$/;
  static LIMITS = {
    goal: { min: 1, max: 100_000_000, label: "Ціль", unit: "₴" },
    saved: { min: 0, max: 100_000_000, label: "Відкладена сума", unit: "₴" },
    monthly: { min: 0, max: 10_000_000, label: "Щомісячний внесок", unit: "₴" },
    rate: { min: 0, max: 50, label: "Ставка", unit: "%" },
    months: { min: 1, max: 600, label: "Строк", unit: "міс.", integer: true },
  };

  constructor(root = document) {
    this.root = root;
    this.form = root.querySelector("[data-goal-form]");
    this.chartFallback = root.querySelector("[data-chart-fallback]");
    this.chart = null;
    this.money = new Intl.NumberFormat("uk-UA", { maximumFractionDigits: 0 });
    this.monthYear = new Intl.DateTimeFormat("uk-UA", { month: "long", year: "numeric" });
  }

  init() {
    this.form.addEventListener("input", () => this.update());
    this.form.addEventListener("reset", () => requestAnimationFrame(() => this.update())); // після скидання значень
    document.addEventListener("rb:themechange", () => this.update());
    this.update();
  }

  parse(name) {
    const limits = SavingsGoalCalculator.LIMITS[name];
    const text = this.form.elements[name].value.trim().replace(/\s+/g, "");
    if (!text) return { error: `${limits.label}: введіть число.` };
    if (!SavingsGoalCalculator.NUMBER_RE.test(text)) return { error: `${limits.label}: лише цифри, до двох знаків після коми.` };
    const value = Number(text.replace(",", "."));
    if (limits.integer && !Number.isInteger(value)) return { error: `${limits.label}: ціле число місяців.` };
    if (value < limits.min || value > limits.max) {
      return { error: `${limits.label}: від ${this.money.format(limits.min)} до ${this.money.format(limits.max)} ${limits.unit}.` };
    }
    return { value };
  }

  readInputs() {
    const values = {};
    const errors = {};
    for (const name of Object.keys(SavingsGoalCalculator.LIMITS)) {
      const result = this.parse(name);
      if (result.error) errors[name] = result.error;
      else values[name] = result.value;
    }
    return { values, errors };
  }

  // Баланс після n місяців (послідовно, щоб збігатися з графіком місяць за місяцем).
  balanceSeries(saved, monthly, rate, limit) {
    const r = rate / 100 / 12;
    const series = [saved];
    let balance = saved;
    for (let month = 1; month <= limit; month++) {
      balance = balance * (1 + r) + monthly;
      series.push(balance);
    }
    return series;
  }

  monthsToGoal({ goal, saved, monthly, rate }) {
    if (saved >= goal) return 0;
    if (monthly === 0 && rate === 0) return null; // сума ніколи не зростає
    const series = this.balanceSeries(saved, monthly, rate, SavingsGoalCalculator.MAX_MONTHS);
    const month = series.findIndex((balance) => balance >= goal);
    return month === -1 ? null : month;
  }

  // Потрібний внесок для n місяців: FV = saved·(1+r)^n + m·((1+r)^n − 1)/r  ⇒  m = (goal − saved·(1+r)^n)·r / ((1+r)^n − 1).
  requiredMonthly({ goal, saved, rate, months }) {
    const r = rate / 100 / 12;
    const growth = (1 + r) ** months;
    const gap = goal - saved * growth;
    if (gap <= 0) return 0;
    return r === 0 ? gap / months : (gap * r) / (growth - 1);
  }

  showErrors(errors) {
    for (const name of Object.keys(SavingsGoalCalculator.LIMITS)) {
      const field = this.form.elements[name];
      const message = this.form.querySelector(`[data-error-for="${name}"]`);
      field.setAttribute("aria-invalid", String(Boolean(errors[name])));
      message.textContent = errors[name] || "";
      message.hidden = !errors[name];
    }
  }

  setResult(name, text) {
    this.root.querySelector(`[data-result="${name}"]`).textContent = text;
  }

  update() {
    const { values, errors } = this.readInputs();
    this.showErrors(errors);
    if (Object.keys(errors).length) {
      ["months", "required"].forEach((name) => this.setResult(name, "—"));
      this.setResult("date", "Виправте поля з помилками.");
      this.setResult("required-note", "");
      this.setProgress(0);
      return;
    }
    const months = this.monthsToGoal(values);
    if (months === 0) {
      this.setResult("months", "Ціль досягнуто");
      this.setResult("date", "Відкладена сума вже не менша за ціль.");
    } else if (months === null) {
      this.setResult("months", "Не досягнете");
      this.setResult("date", values.monthly === 0 && values.rate === 0
        ? "Без внесків і відсотків сума не зростає."
        : "За 50 років ціль не досягається — збільште внесок.");
    } else {
      const target = new Date();
      target.setMonth(target.getMonth() + months);
      this.setResult("months", `${months} ${this.plural(months)}`);
      this.setResult("date", `Приблизно ${this.monthYear.format(target)}`);
    }
    const required = this.requiredMonthly(values);
    this.setResult("required", required === 0 ? "0 ₴" : `${this.money.format(Math.ceil(required))} ₴ / міс.`);
    this.setResult("required-note", required === 0
      ? "Відкладена сума з відсотками вже покриває ціль."
      : `За ${values.months} ${this.plural(values.months)} при ставці ${values.rate} %.`);
    this.setProgress(Math.min(100, Math.round((values.saved / values.goal) * 100)));
    this.renderChart(values, months);
  }

  plural(n) {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return "місяць";
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "місяці";
    return "місяців";
  }

  setProgress(percent) {
    this.root.querySelector("[data-progress]").setAttribute("aria-valuenow", String(percent));
    this.root.querySelector("[data-progress-bar]").style.width = `${percent}%`; // CSSOM, дозволено CSP без 'unsafe-inline'
    this.setResult("progress-text", `${percent} %`);
  }

  renderChart(values, months) {
    if (typeof window.Chart !== "function") {
      this.chartFallback.hidden = false;
      return;
    }
    const horizon = Math.min(SavingsGoalCalculator.MAX_MONTHS, Math.max(values.months, months ?? 0, 1));
    const series = this.balanceSeries(values.saved, values.monthly, values.rate, horizon);
    const dark = document.documentElement.classList.contains("dark");
    const text = dark ? "#e2e8f0" : "#334155";
    const grid = dark ? "rgba(148,163,184,.25)" : "rgba(100,116,139,.2)";
    const data = {
      labels: series.map((_, month) => month),
      datasets: [
        { label: "Заощадження", data: series.map((v) => Math.round(v)), borderColor: dark ? "#a5b4fc" : "#4338ca", backgroundColor: "transparent", pointRadius: 0, tension: 0.15 },
        { label: "Ціль", data: series.map(() => values.goal), borderColor: "#0f766e", borderDash: [6, 4], pointRadius: 0 },
      ],
    };
    const options = {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: { legend: { labels: { color: text } }, tooltip: { callbacks: { title: (items) => `Місяць ${items[0].label}`, label: (ctx) => `${ctx.dataset.label}: ${this.money.format(ctx.parsed.y)} ₴` } } },
      scales: {
        x: { title: { display: true, text: "місяці", color: text }, ticks: { color: text, maxTicksLimit: 12 }, grid: { color: grid } },
        y: { beginAtZero: true, ticks: { color: text }, grid: { color: grid } },
      },
    };
    if (this.chart) {
      this.chart.data = data;
      this.chart.options = options;
      this.chart.update("none");
      return;
    }
    this.chart = new window.Chart(this.root.querySelector('[data-chart="goal"]'), { type: "line", data, options });
  }
}

document.addEventListener("DOMContentLoaded", () => {
  window.rbGoal = new SavingsGoalCalculator();
  window.rbGoal.init();
});
