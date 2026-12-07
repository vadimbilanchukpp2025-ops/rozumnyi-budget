// Форма зворотного зв'язку: клієнтська перевірка регулярними виразами і маска телефону +380 XX XXX XX XX.
// Клієнтська перевірка — для зручності користувача; справжній сервер мав би перевірити дані ще раз.
class ContactForm {
  static RULES = {
    name: { re: /^[A-Za-zА-ЩЬЮЯҐЄІЇа-щьюяґєії]+(?:['’ -][A-Za-zА-ЩЬЮЯҐЄІЇа-щьюяґєії]+)*$/, min: 2, max: 50,
      message: "Ім'я: 2–50 літер; пробіл, апостроф і дефіс — лише між літерами." },
    email: { re: /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/, max: 254,
      message: "Email у форматі name@example.com." },
    phone: { re: /^\+380\d{9}$/, message: "Телефон у форматі +380 XX XXX XX XX (12 цифр)." },
  };

  constructor(root = document) {
    this.form = root.querySelector("[data-contact-form]");
    this.success = root.querySelector("[data-contact-success]");
    this.touched = new Set();
  }

  init() {
    this.form.addEventListener("submit", (event) => this.submit(event));
    this.form.elements.phone.addEventListener("input", () => this.maskPhone());
    this.form.addEventListener("focusout", (event) => {
      if (!event.target.name) return;
      this.touched.add(event.target.name);
      this.showErrors(this.validate(), [event.target.name]);
    });
    this.form.addEventListener("input", (event) => {
      this.success.hidden = true;
      if (this.touched.has(event.target.name)) this.showErrors(this.validate(), [event.target.name]);
    });
  }

  digits(value) {
    let digits = value.replace(/\D/g, "");
    if (digits.startsWith("0")) digits = `38${digits}`; // 050… → 38050…
    if (digits.startsWith("80")) digits = `3${digits}`;
    return digits.slice(0, 12);
  }

  maskPhone() {
    const field = this.form.elements.phone;
    const d = this.digits(field.value);
    if (!d) {
      field.value = "";
      return;
    }
    const parts = [d.slice(0, 3), d.slice(3, 5), d.slice(5, 8), d.slice(8, 10), d.slice(10, 12)].filter(Boolean);
    field.value = `+${parts.join(" ")}`;
  }

  validate() {
    const el = this.form.elements;
    const errors = {};
    const name = el.name.value.trim();
    const nameRule = ContactForm.RULES.name;
    if (!name) errors.name = "Вкажіть ім'я.";
    else if (name.length < nameRule.min || name.length > nameRule.max || !nameRule.re.test(name)) errors.name = nameRule.message;
    const email = el.email.value.trim();
    if (!email) errors.email = "Вкажіть email.";
    else if (email.length > ContactForm.RULES.email.max || !ContactForm.RULES.email.re.test(email)) errors.email = ContactForm.RULES.email.message;
    const phone = `+${this.digits(el.phone.value)}`;
    if (phone === "+") errors.phone = "Вкажіть телефон.";
    else if (!ContactForm.RULES.phone.re.test(phone)) errors.phone = ContactForm.RULES.phone.message;
    if (!el.topic.value) errors.topic = "Оберіть тему.";
    const message = el.message.value.trim();
    if (message.length < 10) errors.message = "Повідомлення: щонайменше 10 символів.";
    else if (message.length > 1000) errors.message = "Повідомлення: до 1000 символів.";
    if (!el.consent.checked) errors.consent = "Потрібна згода на обробку даних.";
    return errors;
  }

  showErrors(errors, only = null) {
    for (const name of ["name", "email", "phone", "topic", "message", "consent"]) {
      if (only && !only.includes(name)) continue;
      const field = this.form.elements[name];
      const message = this.form.querySelector(`[data-error-for="${name}"]`);
      field.setAttribute("aria-invalid", String(Boolean(errors[name])));
      message.textContent = errors[name] || "";
      message.hidden = !errors[name];
    }
  }

  submit(event) {
    event.preventDefault();
    const errors = this.validate();
    ["name", "email", "phone", "topic", "message", "consent"].forEach((name) => this.touched.add(name));
    this.showErrors(errors);
    const first = Object.keys(errors)[0];
    if (first) {
      this.form.elements[first].focus();
      this.success.hidden = true;
      return;
    }
    this.form.reset();
    this.touched.clear();
    this.showErrors({});
    this.success.hidden = false;
    this.success.focus?.();
  }
}

document.addEventListener("DOMContentLoaded", () => {
  window.rbContact = new ContactForm();
  window.rbContact.init();
});
