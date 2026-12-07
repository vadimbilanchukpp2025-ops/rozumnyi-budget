// Спільна поведінка всіх сторінок: перемикач теми (зберігається в localStorage), мобільне меню, рік у підвалі.
class SiteShell {
  static THEME_KEY = "rb.theme";

  constructor(root = document) {
    this.root = root;
    this.html = root.documentElement;
    this.themeButton = root.querySelector("[data-theme-toggle]");
    this.themeIcon = root.querySelector("[data-theme-icon]");
    this.menuButton = root.querySelector("[data-menu-toggle]");
    this.menu = root.getElementById("mobile-menu");
  }

  init() {
    this.syncThemeButton();
    this.themeButton?.addEventListener("click", () => this.toggleTheme());
    this.menuButton?.addEventListener("click", () => this.setMenu(this.menu.classList.contains("hidden")));
    this.root.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && this.menuButton?.getAttribute("aria-expanded") === "true") {
        this.setMenu(false);
        this.menuButton.focus();
      }
    });
    window.matchMedia("(min-width: 768px)").addEventListener("change", (event) => {
      if (event.matches) this.setMenu(false);
    });
    this.root.querySelectorAll("[data-year]").forEach((node) => {
      node.textContent = String(new Date().getFullYear());
    });
  }

  isDark() {
    return this.html.classList.contains("dark");
  }

  // localStorage може бути недоступний (приватний режим, заборона cookie) — тоді тема просто не запам'ятовується.
  saveTheme(value) {
    try {
      localStorage.setItem(SiteShell.THEME_KEY, value);
    } catch {
      // вибір діє до перезавантаження сторінки
    }
  }

  toggleTheme() {
    const dark = !this.isDark();
    this.html.classList.toggle("dark", dark);
    this.saveTheme(dark ? "dark" : "light");
    this.syncThemeButton();
    document.dispatchEvent(new CustomEvent("rb:themechange", { detail: { dark } }));
  }

  syncThemeButton() {
    if (!this.themeButton) return;
    const dark = this.isDark();
    this.themeButton.setAttribute("aria-pressed", String(dark));
    this.themeButton.setAttribute("aria-label", dark ? "Світла тема" : "Темна тема");
    if (this.themeIcon) this.themeIcon.textContent = dark ? "☀️" : "🌙";
  }

  setMenu(open) {
    if (!this.menu || !this.menuButton) return;
    this.menu.classList.toggle("hidden", !open);
    this.menuButton.setAttribute("aria-expanded", String(open));
    this.menuButton.setAttribute("aria-label", open ? "Закрити меню" : "Відкрити меню");
  }
}

document.addEventListener("DOMContentLoaded", () => {
  window.rbSite = new SiteShell();
  window.rbSite.init();
});
