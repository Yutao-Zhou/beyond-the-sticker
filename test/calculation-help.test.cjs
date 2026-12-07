const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("mouse hover opens the calculation and touch relies on an explicit tap", () => {
  const listeners = {};
  const cells = new Map();
  const panel = {
    id: "calculation-help", hidden: true, style: {}, offsetWidth: 200, offsetHeight: 80,
    querySelector(selector) {
      const element = {};
      cells.set(selector, element);
      return element;
    },
    addEventListener() {},
    matches: () => false,
  };
  const document = {
    documentElement: { clientWidth: 350, clientHeight: 640 },
    getElementById: () => panel,
    addEventListener(type, handler) { listeners[type] = handler; },
  };
  const window = { StickerLanguage: { isEnglish: () => true }, StickerExplanations: { explain: () => ["$100 × 2"] }, addEventListener() {} };
  let afterPointerLeaves;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../calculation-help.js"), "utf8"), {
    window, document, clearTimeout: () => { afterPointerLeaves = undefined; },
    setTimeout: (handler) => { afterPointerLeaves = handler; },
  });
  const attributes = new Map([["aria-expanded", "false"]]);
  const button = {
    dataset: {}, isConnected: true, matches: (selector) => selector === "[data-calc]",
    getBoundingClientRect: () => ({ left: 10, top: 110, bottom: 140, width: 48 }),
    closest: () => button, contains: (element) => element === button,
    hasAttribute: (name) => attributes.has(name), setAttribute: (name, value) => attributes.set(name, value),
    removeAttribute: (name) => attributes.delete(name),
  };
  window.StickerCalculationHelp.attach(button, {}, "monthly", "Monthly cost", "$200");
  listeners.pointerover({ target: button, pointerType: "mouse" });
  assert.equal(panel.hidden, false);
  assert.equal(cells.get(".calculation-help-formula").textContent, "$100 × 2");
  listeners.pointerout({ target: button, relatedTarget: null });
  afterPointerLeaves();
  assert.equal(panel.hidden, true);
  listeners.pointerover({ target: button, pointerType: "touch" });
  assert.equal(panel.hidden, true);
  listeners.click({ target: button, composedPath: () => [button] });
  assert.equal(attributes.get("aria-expanded"), "true");
  listeners.click({ target: button, composedPath: () => [button] });
  assert.equal(panel.hidden, true);
});
