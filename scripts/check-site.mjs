// Перевірка перед розгортанням (GitHub Actions). Кожна помилка називає файл і причину.
import { existsSync, readFileSync, readdirSync } from "node:fs";

class SiteCheck {
  constructor() {
    this.pages = readdirSync(".").filter((name) => name.endsWith(".html"));
    this.errors = [];
  }

  fail(file, message) {
    this.errors.push(`${file}: ${message}`);
  }

  checkPage(file) {
    const html = readFileSync(file, "utf8");
    const references = new Set([...html.matchAll(/\s(?:src|href)="([^"#?]+)/g)].map((match) => match[1]));
    for (const ref of references) {
      if (!/^(https?:|mailto:|tel:|data:)/.test(ref) && !existsSync(ref)) this.fail(file, `посилання на відсутній файл "${ref}"`);
    }
    const h1 = (html.match(/<h1[\s>]/g) || []).length;
    if (h1 !== 1) this.fail(file, `очікується рівно один <h1>, знайдено ${h1}`);
    for (const [tag] of html.matchAll(/<img\b[^>]*>/g)) {
      if (!/\salt="/.test(tag)) this.fail(file, `<img> без alt: ${tag.slice(0, 70)}`);
    }
    if (!/<html[^>]*\slang="uk"/.test(html)) this.fail(file, 'немає lang="uk"');
    if (!/<meta\s+name="description"/.test(html)) this.fail(file, "немає meta description");
    if (!/<meta\s+property="og:title"/.test(html)) this.fail(file, "немає Open Graph (og:title)");
    if (/(?:src|href)="http:\/\//.test(html)) this.fail(file, "ресурс через незахищений http://");
    for (const [, id] of html.matchAll(/aria-describedby="([^"]+)"/g)) {
      if (!html.includes(`id="${id}"`)) this.fail(file, `aria-describedby посилається на відсутній id "${id}"`);
    }
  }

  checkJson(file) {
    try {
      JSON.parse(readFileSync(file, "utf8"));
    } catch (error) {
      this.fail(file, `некоректний JSON (${error.message})`);
    }
  }

  run() {
    if (this.pages.length < 4) this.fail(".", `потрібно щонайменше 4 сторінки, знайдено ${this.pages.length}`);
    this.pages.forEach((page) => this.checkPage(page));
    ["data.json", "vercel.json"].forEach((file) => this.checkJson(file));
    if (this.errors.length) {
      console.error(`Перевірку не пройдено (${this.errors.length}):\n- ${this.errors.join("\n- ")}`);
      process.exit(1);
    }
    console.log(`Перевірку пройдено: ${this.pages.length} сторінок, data.json і vercel.json коректні`);
  }
}

new SiteCheck().run();
