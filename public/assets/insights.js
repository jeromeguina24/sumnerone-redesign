/* "What to consider" drawer: decision-support Q&As for product cards.
   Cards carry <button class="pc-insight" data-insight="topic-id">. Content lives in assets/insights.json. */
(function () {
  "use strict";

  const triggers = document.querySelectorAll("[data-insight]");
  if (!triggers.length) return;

  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let data = null;
  let loading = null;
  let lastTrigger = null;
  let openTopic = null;

  function load() {
    if (data) return Promise.resolve(data);
    if (!loading) {
      loading = fetch("assets/insights.json", { headers: { Accept: "application/json" } })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error("insights " + r.status))))
        .then((d) => (data = d))
        .catch((err) => { loading = null; throw err; });
    }
    return loading;
  }

  /* ---------- Drawer shell (built once) ---------- */
  const PLUS = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path class="v" d="M12 5v14"/><path d="M5 12h14"/></svg>';
  const scrim = document.createElement("div");
  scrim.className = "s1d-scrim";
  scrim.hidden = true;
  const drawer = document.createElement("div");
  drawer.className = "s1d";
  drawer.hidden = true;
  drawer.setAttribute("role", "dialog");
  drawer.setAttribute("aria-modal", "true");
  drawer.setAttribute("aria-labelledby", "s1d-title");
  drawer.innerHTML =
    '<div class="s1d-head"><p class="s1d-eyebrow"></p>' +
    '<button type="button" class="s1d-close" aria-label="Close"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>' +
    '<div class="s1d-scroll"><h2 class="s1d-title" id="s1d-title" tabindex="-1"><span class="s1d-t1">Questions worth asking</span> <span class="s1d-t2"></span></h2>' +
    '<ul class="s1d-list"></ul>' +
    '<a class="btn btn-solid btn-lg s1d-cta" href="#contact"></a></div>';
  document.body.append(scrim, drawer);

  const $ = (s) => drawer.querySelector(s);
  const list = $(".s1d-list");
  const cta = $(".s1d-cta");

  function render(topicId) {
    const topic = data.topics[topicId];
    const page = data.pages[topic.page] || {};
    $(".s1d-eyebrow").textContent = page.eyebrow || "Insights";
    $(".s1d-t2").textContent = "about " + topic.about;
    cta.textContent = page.cta || "Let’s talk";
    // forms.js reads this to tell sales which drawer the visitor came from.
    cta.dataset.contextCta = "What to consider: " + topic.about;
    list.replaceChildren(...topic.questions.map((item, i) => {
      const li = document.createElement("li");
      const id = "s1d-a" + i;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "s1d-q";
      btn.setAttribute("aria-expanded", "false");
      btn.setAttribute("aria-controls", id);
      btn.innerHTML = "<span></span>" + PLUS;
      btn.firstChild.textContent = item.q;
      const ans = document.createElement("div");
      ans.className = "s1d-a";
      ans.id = id;
      ans.hidden = true;
      const p = document.createElement("p");
      p.textContent = item.a;
      ans.append(p);
      const h3 = document.createElement("h3");
      h3.append(btn);
      li.append(h3, ans);
      return li;
    }));
    $(".s1d-scroll").scrollTop = 0;
  }

  list.addEventListener("click", (e) => {
    const btn = e.target.closest(".s1d-q");
    if (!btn) return;
    const open = btn.getAttribute("aria-expanded") !== "true";
    btn.setAttribute("aria-expanded", String(open));
    document.getElementById(btn.getAttribute("aria-controls")).hidden = !open;
  });

  /* ---------- Open / close ---------- */
  function lockPage(on) {
    // Hide the page scrollbar without moving the page, so the visitor stays exactly where they were.
    const gap = window.innerWidth - document.documentElement.clientWidth;
    document.documentElement.classList.toggle("s1d-open", on);
    document.body.style.paddingRight = on && gap > 0 ? gap + "px" : "";
  }

  async function open(topicId, trigger) {
    lastTrigger = trigger;
    try {
      await load();
    } catch {
      location.hash = "#contact"; // content unavailable: fall back to the conversation
      return;
    }
    if (!data.topics[topicId]) return;
    render(topicId);
    openTopic = topicId;
    scrim.hidden = false;
    drawer.hidden = false;
    lockPage(true);
    requestAnimationFrame(() => {
      scrim.classList.add("is-open");
      drawer.classList.add("is-open");
    });
    $(".s1d-title").focus({ preventScroll: true });
    document.addEventListener("keydown", onKey);
  }

  function close(restoreFocus = true) {
    if (!openTopic) return;
    openTopic = null;
    document.removeEventListener("keydown", onKey);
    scrim.classList.remove("is-open");
    drawer.classList.remove("is-open");
    const finish = () => { scrim.hidden = true; drawer.hidden = true; };
    if (reduceMotion.matches) finish(); else setTimeout(finish, 260);
    lockPage(false);
    if (restoreFocus && lastTrigger) lastTrigger.focus({ preventScroll: true });
  }

  function onKey(e) {
    if (e.key === "Escape") { e.stopPropagation(); close(); return; }
    if (e.key !== "Tab") return;
    // Keep keyboard focus inside the drawer while it is open.
    const items = [...drawer.querySelectorAll("button, a[href]")].filter((el) => el.offsetParent !== null);
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || !drawer.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  $(".s1d-close").addEventListener("click", () => close());
  scrim.addEventListener("click", () => close());
  cta.addEventListener("click", () => close(false)); // the link then takes them to the contact form
  window.addEventListener("hashchange", () => close(false));

  triggers.forEach((t) => {
    t.addEventListener("click", () => open(t.dataset.insight, t));
    t.addEventListener("pointerenter", () => load().catch(() => {}), { once: true }); // warm the content
  });
})();
