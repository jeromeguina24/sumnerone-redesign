/* "What to consider" guide drawer: decision-support Q&As for product cards.
   A card holds <button class="pc-insight" data-insight="guide-id" hidden>. Content and the "live" switch
   live in assets/insights.json. Each open guide has a shareable URL (?guide=<id>) that works with Back/Forward. */
(function () {
  "use strict";

  const triggers = [...document.querySelectorAll("[data-insight]")];
  if (!triggers.length) return;

  const PARAM = "guide";
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let data = null;
  let current = null; // id of the open guide
  let pushed = false; // did we add a history entry for the open guide?
  let lastTrigger = null;

  /* ---------- Analytics hook: silent until analytics + consent exist ---------- */
  function track(event, extra) {
    const detail = Object.assign({ event, guide: current }, extra);
    window.dispatchEvent(new CustomEvent("s1:guide", { detail }));
    if (Array.isArray(window.dataLayer)) window.dataLayer.push(Object.assign({ event: "guide_" + event, guide_id: current }, extra));
  }

  /* ---------- URL helpers (keeps the site's #view routing intact) ---------- */
  const guideInUrl = () => new URL(location.href).searchParams.get(PARAM);
  function urlWith(id) {
    const u = new URL(location.href);
    if (id) u.searchParams.set(PARAM, id); else u.searchParams.delete(PARAM);
    return u.pathname + u.search + u.hash;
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
    '<button type="button" class="s1d-close" aria-label="Close guide"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>' +
    '<div class="s1d-scroll">' +
    '<h2 class="s1d-title" id="s1d-title" tabindex="-1"><span class="s1d-t1">Questions worth asking</span> <span class="s1d-t2"></span></h2>' +
    '<p class="s1d-sub"></p><p class="s1d-intro" hidden></p>' +
    '<ul class="s1d-list"></ul>' +
    '<section class="s1d-extra s1d-evidence" hidden><h3>From the field</h3><ul></ul></section>' +
    '<section class="s1d-extra s1d-stories" hidden><h3>Customer stories</h3><ul></ul></section>' +
    '<div class="s1d-ctabox"><h3 class="s1d-cta-h"></h3><p class="s1d-cta-p"></p><a class="btn btn-solid btn-lg s1d-cta" href="#contact"></a></div>' +
    "</div>";
  document.body.append(scrim, drawer);

  const $ = (s) => drawer.querySelector(s);
  const list = $(".s1d-list");
  const cta = $(".s1d-cta");

  function fillList(section, items, make) {
    section.hidden = !items || !items.length;
    section.querySelector("ul").replaceChildren(...(items || []).map(make));
  }

  function render(id) {
    const g = data.topics[id];
    const page = data.pages[g.page] || {};
    const c = page.cta || {};
    $(".s1d-eyebrow").textContent = page.eyebrow || "Insights";
    $(".s1d-t2").textContent = "about " + g.about;
    $(".s1d-sub").textContent = page.subtitle || "";
    $(".s1d-sub").hidden = !page.subtitle;
    $(".s1d-intro").textContent = g.intro || "";
    $(".s1d-intro").hidden = !g.intro;
    $(".s1d-cta-h").textContent = c.heading || "";
    $(".s1d-cta-p").textContent = c.text || "";
    cta.textContent = c.label || "Let’s talk";
    cta.setAttribute("href", c.href || "#contact");
    cta.dataset.contextCta = "What to consider: " + g.about; // forms.js passes this to sales with the lead

    list.replaceChildren(...g.questions.map((item, i) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "s1d-q";
      btn.dataset.i = i;
      btn.setAttribute("aria-expanded", "false");
      btn.setAttribute("aria-controls", "s1d-a" + i);
      btn.innerHTML = "<span></span>" + PLUS;
      btn.firstChild.textContent = item.q;
      const ans = document.createElement("div");
      ans.className = "s1d-a";
      ans.id = "s1d-a" + i;
      ans.hidden = true;
      const p = document.createElement("p");
      p.textContent = item.a;
      ans.append(p);
      const h3 = document.createElement("h3");
      h3.append(btn);
      li.append(h3, ans);
      return li;
    }));

    fillList($(".s1d-evidence"), g.evidence, (t) => { const li = document.createElement("li"); li.textContent = t; return li; });
    fillList($(".s1d-stories"), g.stories, (s) => {
      const li = document.createElement("li");
      const b = document.createElement("strong");
      b.textContent = s.title || "";
      li.append(b);
      if (s.text) li.append(document.createTextNode(" " + s.text));
      if (s.href) { const a = document.createElement("a"); a.href = s.href; a.textContent = " Read the story"; li.append(a); }
      return li;
    });
    $(".s1d-scroll").scrollTop = 0;
  }

  list.addEventListener("click", (e) => {
    const btn = e.target.closest(".s1d-q");
    if (!btn) return;
    const open = btn.getAttribute("aria-expanded") !== "true";
    if (open) {
      // Keep one answer open at a time: fold any other open question first.
      list.querySelectorAll('.s1d-q[aria-expanded="true"]').forEach((other) => {
        other.setAttribute("aria-expanded", "false");
        document.getElementById(other.getAttribute("aria-controls")).hidden = true;
      });
    }
    btn.setAttribute("aria-expanded", String(open));
    document.getElementById(btn.getAttribute("aria-controls")).hidden = !open;
    if (open) track("question", { question: Number(btn.dataset.i) });
  });

  /* ---------- Open / close ---------- */
  function lockPage(on) {
    // Hide the page scrollbar without moving the page, so the visitor stays exactly where they were.
    const gap = window.innerWidth - document.documentElement.clientWidth;
    document.documentElement.classList.toggle("s1d-open", on);
    document.body.style.paddingRight = on && gap > 0 ? gap + "px" : "";
  }

  const isLive = (id) => !!(data && data.topics[id] && data.topics[id].live);

  function show(id, trigger) {
    lastTrigger = trigger || triggers.find((t) => t.dataset.insight === id) || null;
    render(id);
    current = id;
    scrim.hidden = false;
    drawer.hidden = false;
    lockPage(true);
    requestAnimationFrame(() => { scrim.classList.add("is-open"); drawer.classList.add("is-open"); });
    $(".s1d-title").focus({ preventScroll: true });
    document.addEventListener("keydown", onKey);
    track("open");
  }

  function hide(restoreFocus) {
    if (!current) return;
    current = null;
    document.removeEventListener("keydown", onKey);
    scrim.classList.remove("is-open");
    drawer.classList.remove("is-open");
    const finish = () => { if (!current) { scrim.hidden = true; drawer.hidden = true; } };
    if (reduceMotion.matches) finish(); else setTimeout(finish, 260);
    lockPage(false);
    if (restoreFocus && lastTrigger && lastTrigger.offsetParent) lastTrigger.focus({ preventScroll: true });
  }

  // Close from the UI (close button, Esc, backdrop): step back through history if we added an entry.
  function closeFromUi() {
    if (pushed) { pushed = false; history.back(); return; } // popstate finishes the close
    history.replaceState(history.state, "", urlWith(null));
    hide(true);
  }

  function onKey(e) {
    if (e.key === "Escape") { e.stopImmediatePropagation(); closeFromUi(); return; }
    if (e.key !== "Tab") return;
    const items = [...drawer.querySelectorAll("button, a[href]")].filter((el) => el.offsetParent !== null);
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || !drawer.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  $(".s1d-close").addEventListener("click", closeFromUi);
  scrim.addEventListener("click", closeFromUi);
  cta.addEventListener("click", () => {
    track("cta");
    // Drop ?guide= from this history entry; the link then goes on to the contact form.
    history.replaceState(history.state, "", urlWith(null));
    pushed = false;
    hide(false);
  });

  window.addEventListener("popstate", () => {
    const id = guideInUrl();
    if (id && isLive(id)) { if (id !== current) { pushed = false; show(id); } }
    else hide(true);
  });
  window.addEventListener("hashchange", () => {
    if (!current) return;
    history.replaceState(history.state, "", urlWith(null));
    pushed = false;
    hide(false);
  });

  triggers.forEach((t) => t.addEventListener("click", () => {
    const id = t.dataset.insight;
    if (!isLive(id)) return;
    history.pushState(history.state, "", urlWith(id));
    pushed = true;
    show(id, t);
  }));

  /* ---------- Start: show buttons for live guides, open a shared link ---------- */
  fetch("assets/insights.json", { headers: { Accept: "application/json" } })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error("insights " + r.status))))
    .then((d) => {
      data = d;
      triggers.forEach((t) => { t.hidden = !isLive(t.dataset.insight); });
      const id = guideInUrl();
      if (!id) return;
      if (!isLive(id)) { history.replaceState(history.state, "", urlWith(null)); return; }
      const card = triggers.find((t) => t.dataset.insight === id);
      if (card) card.closest(".pc-card")?.scrollIntoView({ block: "center", inline: "nearest" });
      show(id, card);
    })
    .catch(() => { /* no content: buttons stay hidden, cards still work */ });
})();
