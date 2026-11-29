"use strict";

(() => {
  const { t, isEnglish } = window.StickerLanguage;
  const canonicalPage = "https://yutaozhou.com/beyond-the-sticker/";
  const configuredId = document.querySelector('meta[name="analytics-website-id"]').content.trim().toLowerCase();
  const page = new URL(window.location.href);
  const publishedPage = new URL(canonicalPage);
  const enabled = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(configuredId) && page.origin === publishedPage.origin &&
    (page.pathname === publishedPage.pathname || page.pathname === `${publishedPage.pathname}index.html`);
  const storageKey = "beyond-the-sticker.analytics-consent";
  const noticeVersion = 1;
  const panel = document.getElementById("privacy-panel");
  const openButton = document.getElementById("privacy-link");
  const closeButton = document.getElementById("privacy-close");
  const choices = [...panel.querySelectorAll("[data-analytics-choice]")];
  let restoreFocus = false;
  let sent = false;
  let pendingRequest;
  let choice = readChoice();

  function readChoice() {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) ?? "null");
      if (stored?.version === noticeVersion && stored?.website === configuredId && ["allowed", "declined"].includes(stored.value)) return stored.value;
    } catch {
      // Missing or inaccessible storage leaves analytics off until consent.
    }
    return null;
  }

  function sendPageView() {
    if (!enabled || choice !== "allowed" || sent) return;
    sent = true;
    pendingRequest = new AbortController();
    fetch("https://gateway.umami.is/api/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: pendingRequest.signal,
      body: JSON.stringify({
        type: "event",
        payload: {
          website: configuredId,
          hostname: publishedPage.hostname,
          url: publishedPage.pathname,
          title: "Beyond the Sticker",
          language: isEnglish() ? "en" : "zh-CN",
        },
      }),
    }).catch(() => {}).finally(() => { pendingRequest = undefined; });
  }

  function render() {
    document.getElementById("privacy-description").textContent = t(enabled
      ? "经你同意后，本站会向 Umami 发送一次页面访问和所选界面语言。Umami 会收到处理请求所需的常规连接信息。你可随时在这里更改选择。"
      : "本站尚未启用可选访问统计。");
    document.getElementById("privacy-actions").hidden = !enabled;
    document.getElementById("privacy-status").textContent = enabled && choice
      ? t(choice === "allowed" ? "当前设置：已同意访问统计。" : "当前设置：已拒绝访问统计。") : "";
    for (const button of choices) button.setAttribute("aria-pressed", String(choice === button.dataset.analyticsChoice));
  }

  function open(manually) {
    restoreFocus = manually;
    render();
    panel.hidden = false;
    openButton.setAttribute("aria-expanded", "true");
    if (manually) document.getElementById("privacy-title").focus();
  }

  function close() {
    panel.hidden = true;
    openButton.setAttribute("aria-expanded", "false");
    if (restoreFocus) openButton.focus();
    restoreFocus = false;
  }

  for (const button of choices) button.addEventListener("click", () => {
    if (!enabled) return;
    choice = button.dataset.analyticsChoice;
    try {
      localStorage.setItem(storageKey, JSON.stringify({ version: noticeVersion, website: configuredId, value: choice }));
    } catch {
      // The choice still applies to this page.
    }
    if (choice === "declined") pendingRequest?.abort();
    else sendPageView();
    close();
  });

  openButton.addEventListener("click", () => open(true));
  closeButton.addEventListener("click", close);
  panel.addEventListener("keydown", (event) => { if (event.key === "Escape") close(); });
  document.addEventListener("sticker:language", render);
  window.addEventListener("storage", (event) => {
    if (event.key !== storageKey && event.key !== null) return;
    choice = readChoice();
    if (choice !== "allowed") pendingRequest?.abort();
    if (!panel.hidden) render();
  });

  if (enabled && choice === null) open(false);
  else sendPageView();
})();
