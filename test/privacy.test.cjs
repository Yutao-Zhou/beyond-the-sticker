const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync(require.resolve("../privacy.js"), "utf8");

function site(href, analytics) {
  const scripts = [];
  const listeners = {};
  const document = {
    head: { appendChild: (script) => scripts.push(script) },
    createElement: () => ({ dataset: {} }),
    addEventListener(name, listener) { listeners[name] = listener; },
  };
  const window = { location: new URL(href), yzAnalytics: analytics };
  vm.runInNewContext(source, { document, window });
  return { scripts, listeners };
}

test("published pages load the shared analytics script with the calculator project tag", () => {
  for (const path of ["/beyond-the-sticker/", "/beyond-the-sticker/index.html"]) {
    const { scripts } = site(`https://yutaozhou.com${path}?private=123`);
    assert.equal(scripts.length, 1);
    assert.equal(scripts[0].src, "/js/site-analytics.js");
    assert.equal(scripts[0].dataset.project, "beyond-the-sticker");
  }
});

test("other paths, previews, and offline copies skip the shared analytics script", () => {
  for (const location of ["https://yutaozhou.com/", "http://127.0.0.1:8000/", "file:///C:/Calculator/index.html"]) {
    assert.equal(site(location).scripts.length, 0);
  }
});

test("feature clicks delegate only known section names to the site's consent-aware tracker", () => {
  const calls = [];
  const tracker = { track: (name, properties) => calls.push({ name, ...properties }) };
  const click = site("https://yutaozhou.com/beyond-the-sticker/", tracker).listeners.click;
  for (const tab of ["calculator", "compare", "guide", "purchase-price"]) {
    click({ target: { closest: () => ({ dataset: { analyticsTab: tab }, value: "42000" }) } });
  }
  assert.deepEqual(calls, [
    { name: "tool_tab_click", tab: "calculator" },
    { name: "tool_tab_click", tab: "compare" },
    { name: "tool_tab_click", tab: "guide" },
  ]);
  const pending = site("https://yutaozhou.com/beyond-the-sticker/").listeners.click;
  assert.doesNotThrow(() => pending({ target: { closest: () => ({ dataset: { analyticsTab: "guide" } }) } }));
});
