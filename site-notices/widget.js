import { current, getFeed, publicFeed, published, sortFeed } from "./feed.js";

const labels = {
  en: {
    center: "Notices & updates", notices: "Notices", updates: "What's new", details: "Details",
    close: "Close", dismiss: "Dismiss notice", noNotices: "No notices yet.",
    noUpdates: "No updates yet.", unavailable: "Some notices or updates are temporarily unavailable.",
    unread: "unread",
  },
  zh: {
    center: "通知与更新", notices: "站点通知", updates: "功能更新", details: "查看详情",
    close: "关闭", dismiss: "关闭横幅", noNotices: "暂无通知。",
    noUpdates: "暂无更新记录。", unavailable: "部分通知或更新记录暂时无法加载。",
    unread: "条未读",
  },
};

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(text, handler, className) {
  const node = element("button", text, className);
  node.type = "button";
  node.addEventListener("click", handler);
  return node;
}

function saved(key) {
  try {
    const data = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(data)) return new Set(data.filter(id => typeof id === "string"));
  } catch { /* Storage can be disabled. */ }
  return new Set();
}

function save(key, values) {
  try {
    localStorage.setItem(key, JSON.stringify([...values].slice(-500)));
  } catch { /* The current page still remembers the action. */ }
}

const script = document.querySelector("script[data-yz-notices]");
if (script && location.protocol !== "file:" && !document.querySelector("[data-yz-notice-widget]")) {
  mount(script.dataset.yzNotices);
}

function mount(site) {
  const host = element("div");
  host.dataset.yzNoticeWidget = site;
  host.hidden = true;
  const shadow = host.attachShadow({ mode: "open" });
  const stylesheet = element("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = new URL("widget.css", import.meta.url).href;
  stylesheet.addEventListener("load", () => { host.hidden = false; }, { once: true });
  const ribbon = element("div", null, "ribbon");
  const launch = button("", () => show(), "launch");
  launch.setAttribute("aria-haspopup", "dialog");
  const dialog = element("dialog");
  dialog.setAttribute("aria-labelledby", "updates-heading");
  const heading = element("h2");
  heading.id = "updates-heading";
  const close = button("", () => dialog.close(), "close");
  const header = element("header");
  header.append(heading, close);
  const list = element("div", null, "list");
  dialog.append(header, list);
  dialog.addEventListener("click", event => {
    if (event.target === dialog) dialog.close();
  });
  shadow.append(stylesheet, ribbon, launch, dialog);
  (document.querySelector("[data-yz-notice-anchor]") ?? document.body).prepend(host);

  const key = `yz:site-notices:${site}:`;
  const read = saved(key + "read");
  const dismissed = saved(key + "dismissed");
  let all = [];
  let failed = false;
  let lastRender = 0;

  function language() {
    return /^zh\b/i.test(document.documentElement.lang || navigator.language) ? "zh" : "en";
  }

  function show(id) {
    for (const item of all) if (published(item, Date.now())) read.add(item.id);
    save(key + "read", read);
    render();
    if (!dialog.open) dialog.showModal();
    if (id) [...list.querySelectorAll("article")].find(node => node.dataset.id === id)
      ?.scrollIntoView({ block: "nearest" });
  }

  function section(title, entries, empty, lang) {
    const region = element("section");
    region.append(element("h3", title));
    if (!entries.length) region.append(element("p", empty, "empty"));
    for (const item of entries) {
      const article = element("article");
      article.dataset.id = item.id;
      const date = element("time", item.date);
      date.dateTime = item.date;
      article.append(date, element("h4", item[lang].title), element("p", item[lang].summary));
      for (const line of item[lang].body) article.append(element("p", line));
      region.append(article);
    }
    return region;
  }

  function render() {
    host.dataset.theme = document.documentElement.dataset.theme ?? "";
    const lang = language();
    const copy = labels[lang];
    const now = Date.now();
    lastRender = now;
    const items = all.filter(item => published(item, now));
    const unread = items.filter(item => item.notify && current(item, now) && !read.has(item.id)).length;
    launch.textContent = unread ? `${copy.center} · ${unread}` : copy.center;
    launch.setAttribute("aria-label", unread ? `${copy.center} — ${unread} ${copy.unread}` : copy.center);
    heading.textContent = copy.center;
    close.textContent = copy.close;
    list.replaceChildren(
      section(copy.notices, items.filter(item => item.category === "service"), copy.noNotices, lang),
      section(copy.updates, items.filter(item => item.category === "feature"), copy.noUpdates, lang),
    );
    if (failed) list.prepend(element("p", copy.unavailable, "empty"));

    const featured = items.find(item => item.banner && current(item, now) && !dismissed.has(item.id));
    if (ribbon.dataset.active === (featured?.id ?? "") && ribbon.lang === lang) return;
    ribbon.dataset.active = featured?.id ?? "";
    ribbon.lang = lang;
    ribbon.replaceChildren();
    if (!featured) return;
    const announcement = featured[lang];
    const body = element("div", null, "ribbon-copy");
    body.append(element("strong", announcement.title), element("span", announcement.summary));
    const dismiss = button("×", () => {
      dismissed.add(featured.id);
      save(key + "dismissed", dismissed);
      render();
      launch.focus();
    }, "dismiss");
    dismiss.setAttribute("aria-label", copy.dismiss);
    const actions = element("div", null, "ribbon-actions");
    actions.append(button(copy.details, () => show(featured.id)), dismiss);
    ribbon.append(body, actions);
  }

  async function refresh() {
    async function add(url, shared) {
      try {
        const entries = await getFeed(url, site, shared);
        all = sortFeed([...all, ...entries]);
      } catch {
        failed = true;
      }
      render();
    }
    await Promise.all([add(new URL("updates.json", import.meta.url), false), add(publicFeed, true)]);
  }

  render();
  refresh();
  new MutationObserver(render).observe(document.documentElement, {
    attributes: true, attributeFilter: ["lang", "data-theme"],
  });
  window.setInterval(() => {
    if (document.hidden) return;
    const now = Date.now();
    if (all.some(item => [item.startsAt, item.expiresAt].some(time => time > lastRender && time <= now))) render();
  }, 60_000);
}
