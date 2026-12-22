/* SumnerOne site forms: contact + customer center. Talks to the Worker at /api/*. */
(function () {
  "use strict";

  // Which solution each site view or Start Here problem points to.
  const VIEW_KEYS = {
    top: "home", "pi-view": "production-industrial", "oc-view": "office-copiers", "md-view": "mailing-distribution",
    "tc-view": "technology-cybersecurity", "sh-view": "start-here-print", "wp-view": "workplace-print-plans", "cps-view": "campaign-print-studio",
    "pd-view": "print-document", "cc-view": "customer-center",
    "ind-view": "industries", "edu-view": "education", "hc-view": "healthcare", "ps-view": "professional-services",
    "pub-view": "public-sector-nonprofit", "cb-view": "commercial-business",
    "sr-view": "student-readiness", "ec-view": "educator-capacity", "ir-view": "institutional-reach", "ig-view": "information-governance",
  };
  const PAGE_SOLUTION = {
    "production-industrial": "production", "mailing-distribution": "mail", "technology-cybersecurity": "technology",
    "print-document": "print", "office-copiers": "print", "workplace-print-plans": "print", "start-here-print": "print", "campaign-print-studio": "comms",
  };
  const STEM_SOLUTION = { print: "print", comms: "comms", mail: "mail", tech: "technology", inplant: "inplant", prod: "production", unsure: "unsure" };
  const HASH_TYPE = { "service-requests": "service", "order-supplies": "supplies", "meter-reads": "meter", "customer-center": "service" };

  const forms = [...document.querySelectorAll("form[data-s1-form]")];
  if (!forms.length) return;

  let context = {};
  const squash = (s) => (s || "").replace(/\s+/g, " ").trim();
  const currentPage = () => {
    const main = document.querySelector("main:not([hidden])");
    return (main && VIEW_KEYS[main.id]) || "home";
  };

  /* ---------- Remember where the visitor came from ---------- */
  document.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest('a[href="#contact"]');
    if (!a) return;
    context = { page: currentPage(), cta: squash(a.dataset.contextCta || a.textContent).slice(0, 120) };
    const chooser = a.closest("#chooser");
    if (chooser) {
      const cur = window.S1Chooser && window.S1Chooser.current;
      if (cur && cur.stem) context.chooserStem = cur.stem;
      const sentence = chooser.querySelector(".sentence") || chooser.querySelector(".open-stem");
      if (sentence) context.chooserAnswer = squash(sentence.textContent).slice(0, 400);
    }
    applyContext();
  }, true);

  function applyContext() {
    const form = document.querySelector('form[data-s1-form="contact"]');
    if (!form) return;
    const solution = STEM_SOLUTION[context.chooserStem] || PAGE_SOLUTION[context.page];
    if (solution && form.elements.solution && !form.elements.solution.dataset.touched) form.elements.solution.value = solution;
    const told = form.querySelector(".s1-told");
    if (context.chooserAnswer) {
      told.querySelector(".s1-told-text").textContent = "“" + context.chooserAnswer + "”";
      told.hidden = false;
    } else {
      told.hidden = true;
    }
  }

  document.querySelectorAll(".s1-told-clear").forEach((b) => b.addEventListener("click", () => {
    delete context.chooserAnswer;
    delete context.chooserStem;
    b.closest(".s1-told").hidden = true;
  }));
  document.querySelectorAll('select[name="solution"]').forEach((s) => s.addEventListener("change", () => { s.dataset.touched = "1"; }));

  /* ---------- Customer center: request type switcher ---------- */
  function setCustomerType(form, type) {
    const radio = form.querySelector(`input[name="type"][value="${type}"]`);
    if (radio) radio.checked = true;
    form.querySelectorAll("[data-for]").forEach((el) => {
      const on = el.dataset.for.split(" ").includes(type);
      el.hidden = !on;
      el.querySelectorAll("input,select,textarea").forEach((f) => { f.disabled = !on; });
    });
    form.querySelectorAll("[data-label-" + type + "]").forEach((el) => { el.textContent = el.getAttribute("data-label-" + type); });
  }
  const customer = document.querySelector('form[data-s1-form="customer"]');
  if (customer) {
    customer.addEventListener("change", (e) => { if (e.target.name === "type") setCustomerType(customer, e.target.value); });
    const fromHash = () => { const t = HASH_TYPE[location.hash.slice(1)]; if (t) setCustomerType(customer, t); };
    window.addEventListener("hashchange", fromHash);
    setCustomerType(customer, "service");
    fromHash();
  }

  /* ---------- Turnstile (spam protection) ---------- */
  let config = null;
  const widgets = new Map();
  const configReady = fetch("/api/config", { headers: { Accept: "application/json" } })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error("config " + r.status))))
    .then((c) => { config = c; return loadTurnstile(); })
    .catch(() => { config = null; });

  function loadTurnstile() {
    return new Promise((resolve) => {
      window.s1TurnstileReady = () => {
        forms.forEach((form) => {
          const box = form.querySelector(".s1-turnstile");
          if (box && window.turnstile) widgets.set(form, window.turnstile.render(box, { sitekey: config.turnstileSiteKey, size: "flexible" }));
        });
        resolve();
      };
      const s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=s1TurnstileReady";
      s.async = true;
      s.onerror = () => resolve();
      document.head.appendChild(s);
    });
  }

  /* ---------- Validation + submit ---------- */
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function setError(form, name, message) {
    const field = form.querySelector(`[name="${name}"]`);
    const err = form.querySelector(`[data-err="${name}"]`);
    if (err) err.textContent = message || "";
    if (field) {
      if (message) field.setAttribute("aria-invalid", "true"); else field.removeAttribute("aria-invalid");
    }
  }

  function clientCheck(form) {
    const errors = {};
    form.querySelectorAll("[data-required]").forEach((f) => {
      if (f.disabled) return;
      if (f.type === "radio") {
        if (!form.querySelector(`input[name="${f.name}"]:checked`)) errors[f.name] = f.dataset.required;
      } else if (!f.value.trim()) errors[f.name] = f.dataset.required;
    });
    const email = form.elements.email;
    if (email && email.value.trim() && !EMAIL_RE.test(email.value.trim())) errors.email = "Enter a valid email address.";
    const zip = form.elements.zip;
    if (zip && !zip.disabled && zip.value.trim() && !/^\d{5}(-\d{4})?$/.test(zip.value.trim())) errors.zip = "Enter a 5-digit ZIP code.";
    return errors;
  }

  function payload(form) {
    const val = (name) => { const f = form.elements[name]; return f && !f.disabled ? (f.value || "").trim() : ""; };
    const type = form.dataset.s1Form === "contact" ? "contact" : (form.querySelector('input[name="type"]:checked') || {}).value;
    const details = {};
    form.querySelectorAll("[data-detail]").forEach((f) => {
      if (f.disabled) return;
      if (f.type === "radio") { if (f.checked) details[f.name] = f.value; } else if (f.value.trim()) details[f.name] = f.value.trim();
    });
    return {
      type,
      name: val("name"), email: val("email"), phone: val("phone"), organization: val("organization"),
      zip: val("zip"), solution: val("solution"), message: val("message"),
      details,
      context: type === "contact" ? context : { page: currentPage() },
      website: val("website"),
      turnstileToken: widgets.has(form) && window.turnstile ? window.turnstile.getResponse(widgets.get(form)) || "" : "",
    };
  }

  forms.forEach((form) => {
    const status = form.querySelector(".s1-status");
    const button = form.querySelector('button[type="submit"]');
    const done = form.parentElement.querySelector(".s1-done[data-for-form='" + form.dataset.s1Form + "']");

    form.addEventListener("input", (e) => { if (e.target.name) setError(form, e.target.name, ""); });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      status.textContent = "";
      status.classList.remove("is-error");
      form.querySelectorAll("[data-err]").forEach((el) => setError(form, el.dataset.err, ""));

      const errors = clientCheck(form);
      if (Object.keys(errors).length) {
        Object.entries(errors).forEach(([k, v]) => setError(form, k, v));
        const first = form.querySelector('[aria-invalid="true"]');
        if (first) first.focus();
        status.textContent = "Please check the highlighted fields.";
        status.classList.add("is-error");
        return;
      }

      button.disabled = true;
      button.dataset.label = button.dataset.label || button.textContent;
      button.textContent = "Sending…";
      await configReady;
      try {
        if (!config) throw new Error("offline");
        const res = await fetch("/api/submissions", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(payload(form)),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          form.hidden = true;
          if (done) {
            done.querySelector(".s1-ref").textContent = data.reference || "";
            done.hidden = false;
            done.focus();
          }
          return;
        }
        if (data.fields) Object.entries(data.fields).forEach(([k, v]) => setError(form, k, v));
        status.textContent = data.error || "Something went wrong. Please try again.";
        status.classList.add("is-error");
      } catch (err) {
        status.textContent = "We couldn’t send this right now. Please try again in a minute, or contact your local office.";
        status.classList.add("is-error");
      } finally {
        button.disabled = false;
        button.textContent = button.dataset.label;
        if (widgets.has(form) && window.turnstile) window.turnstile.reset(widgets.get(form));
      }
    });
  });

  document.querySelectorAll(".s1-again").forEach((b) => b.addEventListener("click", () => {
    const done = b.closest(".s1-done");
    const form = done.parentElement.querySelector(`form[data-s1-form="${done.dataset.forForm}"]`);
    form.reset();
    if (form.dataset.s1Form === "customer") setCustomerType(form, "service");
    done.hidden = true;
    form.hidden = false;
    const first = form.querySelector("input:not([type=hidden]):not([disabled])");
    if (first) first.focus();
  }));
})();
