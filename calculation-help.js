"use strict";

window.StickerCalculationHelp = (() => {
  const panel = document.getElementById("calculation-help");
  const heading = panel.querySelector(".calculation-help-heading");
  const formula = panel.querySelector(".calculation-help-formula");
  const detail = panel.querySelector(".calculation-help-detail");
  const { isEnglish } = window.StickerLanguage;
  const { explain } = window.StickerExplanations;
  const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  let anchor;
  let pinned = false;
  let closeTimer;
  let dismissed;

  function data(scenario, key, label, display, options) {
    const [rule = "", note = ""] = explain(scenario, key, options);
    return { calc: label, calcDisplay: display, calcRule: rule, calcNote: note };
  }

  function attributes(scenario, key, label, display, options) {
    const { calc, calcDisplay, calcRule, calcNote } = data(scenario, key, label, display, options);
    return `data-calc="${escape(calc)}" data-calc-display="${escape(calcDisplay)}" data-calc-rule="${escape(calcRule)}" data-calc-note="${escape(calcNote)}"`;
  }

  function attach(element, scenario, key, label, display, options) {
    Object.assign(element.dataset, data(scenario, key, label, display, options));
  }

  function button(scenario, key, label, display, options) {
    const name = isEnglish() ? `${label}, ${display}. Show calculation` : `${label}，${display}。查看算法`;
    return `<button type="button" class="calculation-value" aria-label="${escape(name)}" aria-controls="calculation-help" aria-expanded="false" ${attributes(scenario, key, label, display, options)}>${escape(display)}</button>`;
  }

  function close() {
    clearTimeout(closeTimer);
    anchor?.removeAttribute("aria-describedby");
    if (anchor?.hasAttribute("aria-expanded")) anchor.setAttribute("aria-expanded", "false");
    anchor = undefined;
    pinned = false;
    panel.hidden = true;
  }

  function position() {
    if (!anchor) return;
    if (!anchor.isConnected) {
      close();
      return;
    }
    const { clientWidth, clientHeight } = document.documentElement;
    const target = anchor.getBoundingClientRect();
    if (target.bottom < 0 || target.top > clientHeight) {
      close();
      return;
    }
    const edge = 10;
    panel.style.left = `${Math.max(edge, Math.min(clientWidth - panel.offsetWidth - edge, target.left + (target.width - panel.offsetWidth) / 2))}px`;
    const below = target.bottom + 6;
    const above = target.top - panel.offsetHeight - 6;
    panel.style.top = `${below + panel.offsetHeight <= clientHeight - edge || above < edge && below < clientHeight / 2
      ? Math.max(edge, Math.min(below, clientHeight - panel.offsetHeight - edge))
      : Math.max(edge, above)}px`;
  }

  function show(trigger, keepOpen = false) {
    if (anchor !== trigger) close();
    clearTimeout(closeTimer);
    anchor = trigger;
    pinned = keepOpen;
    const { calc, calcDisplay, calcRule, calcNote } = trigger.dataset;
    heading.textContent = `${calc} · ${calcDisplay}`;
    formula.textContent = calcRule;
    detail.textContent = calcNote;
    detail.hidden = !calcNote;
    panel.hidden = false;
    trigger.setAttribute("aria-describedby", panel.id);
    if (trigger.hasAttribute("aria-expanded")) trigger.setAttribute("aria-expanded", "true");
    position();
  }

  function queueClose() {
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      if (!pinned && !panel.matches(":hover") && !anchor?.matches(":hover, :focus-visible")) close();
    }, 160);
  }

  document.addEventListener("pointerover", (event) => {
    const trigger = event.target.closest("[data-calc]");
    if (trigger && trigger !== dismissed && event.pointerType !== "touch" && !pinned) show(trigger);
  });
  document.addEventListener("pointerout", (event) => {
    if (dismissed?.contains(event.target) && !dismissed.contains(event.relatedTarget)) dismissed = undefined;
    if (anchor && anchor.contains(event.target) && !anchor.contains(event.relatedTarget)) queueClose();
  });
  panel.addEventListener("pointerenter", () => clearTimeout(closeTimer));
  panel.addEventListener("pointerleave", queueClose);
  document.addEventListener("focusin", (event) => {
    const trigger = event.target.closest("[data-calc]");
    if (trigger?.matches(":focus-visible")) show(trigger);
    else if (anchor && !panel.contains(event.target)) close();
  });
  document.addEventListener("click", (event) => {
    const trigger = event.composedPath().find((element) => element.matches?.("[data-calc]"));
    if (trigger?.hasAttribute("data-route-stop")) {
      dismissed = trigger;
      close();
      return;
    }
    if (!trigger) {
      if (!panel.contains(event.target)) close();
      return;
    }
    if (pinned && anchor === trigger) close();
    else show(trigger, true);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.hidden) {
      dismissed = anchor;
      close();
    }
  });
  window.addEventListener("resize", position);
  window.addEventListener("scroll", position, true);

  return { attributes, attach, button, close };
})();
