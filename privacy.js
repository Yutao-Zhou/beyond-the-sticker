"use strict";

(() => {
  const { protocol, hostname, pathname } = window.location;
  const published = protocol === "https:" && ["yutaozhou.com", "www.yutaozhou.com"].includes(hostname) &&
    ["/beyond-the-sticker/", "/beyond-the-sticker/index.html"].includes(pathname);
  if (!published) return;

  const shared = document.createElement("script");
  shared.src = "/js/site-analytics.js";
  shared.dataset.project = "beyond-the-sticker";
  document.head.appendChild(shared);

  const sections = new Set(["calculator", "compare", "guide"]);
  document.addEventListener("click", (event) => {
    const tab = event.target.closest?.("[data-analytics-tab]")?.dataset.analyticsTab;
    if (sections.has(tab)) window.yzAnalytics?.track("tool_tab_click", { tab });
  });
})();
