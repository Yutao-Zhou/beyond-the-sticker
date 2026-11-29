const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const script = fs.readFileSync(require.resolve("../privacy.js"), "utf8");
const website = "aaaaaaaa-bbbb-4ccc-addd-eeeeeeeeeeee";
const key = "beyond-the-sticker.analytics-consent";

function element() {
  const listeners = {};
  return {
    hidden: true,
    attrs: {},
    addEventListener(name, listener) { listeners[name] = listener; },
    setAttribute(name, value) { this.attrs[name] = value; },
    click() { listeners.click(); },
    focus() {},
  };
}

function browser({ storage = new Map(), configured = website, href = "https://yutaozhou.com/beyond-the-sticker/?private=value#hash" } = {}) {
  const elements = new Map();
  const getElementById = (id) => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  const allow = { ...element(), dataset: { analyticsChoice: "allowed" } };
  const decline = { ...element(), dataset: { analyticsChoice: "declined" } };
  const panel = getElementById("privacy-panel");
  panel.querySelectorAll = () => [allow, decline];
  const requests = [];
  const windowEvents = {};
  vm.runInNewContext(script, {
    window: {
      location: { href },
      StickerLanguage: { t: (text) => text, isEnglish: () => true },
      addEventListener(event, listener) { windowEvents[event] = listener; },
    },
    document: { querySelector: () => ({ content: configured }), getElementById, addEventListener() {} },
    localStorage: { getItem: (name) => storage.get(name), setItem: (name, value) => storage.set(name, value) },
    fetch(url, config) { requests.push({ url, config }); return Promise.resolve(); },
    URL,
    AbortController,
  });
  return { allow, decline, panel, open: getElementById("privacy-link"), requests, storage, windowEvents };
}

test("analytics only sends a minimal page view after consent", () => {
  const session = browser();
  assert.equal(session.panel.hidden, false);
  assert.equal(session.requests.length, 0);
  session.allow.click();
  assert.equal(session.requests.length, 1);
  const [{ url, config }] = session.requests;
  assert.equal(url, "https://gateway.umami.is/api/send");
  assert.equal(config.credentials, "omit");
  assert.equal(config.referrerPolicy, "no-referrer");
  assert.deepEqual(JSON.parse(config.body), {
    type: "event", payload: { website, hostname: "yutaozhou.com", url: "/beyond-the-sticker/", title: "Beyond the Sticker", language: "en" },
  });
  session.open.click();
  session.allow.click();
  assert.equal(session.requests.length, 1);
});

test("declining and withdrawing consent keep analytics off on later visits", () => {
  const first = browser();
  first.decline.click();
  assert.equal(first.requests.length, 0);
  const next = browser({ storage: first.storage });
  assert.equal(next.panel.hidden, true);
  assert.equal(next.requests.length, 0);
  next.open.click();
  next.allow.click();
  const optedIn = browser({ storage: first.storage });
  assert.equal(optedIn.requests.length, 1);
  optedIn.open.click();
  optedIn.decline.click();
  assert.equal(optedIn.requests[0].config.signal.aborted, true);
  assert.equal(browser({ storage: first.storage }).requests.length, 0);
});

test("consent is only valid for the configured collector on the published site", () => {
  const storage = new Map([[key, JSON.stringify({ version: 1, website, value: "allowed" })]]);
  assert.equal(browser({ storage, configured: "" }).requests.length, 0);
  assert.equal(browser({ storage, href: "file:///C:/Calculator/index.html" }).requests.length, 0);
  assert.equal(browser({ storage, href: "https://yutaozhou.com/other/" }).requests.length, 0);
  const different = browser({ storage, configured: "11111111-2222-4333-a444-555555555555" });
  assert.equal(different.requests.length, 0);
  assert.equal(different.panel.hidden, false);
});
