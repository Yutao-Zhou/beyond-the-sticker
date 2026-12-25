const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { calculate, defaults, purchaseQuote } = require("../model.js");

const browser = { AutoLedger: { purchaseQuote }, StickerLanguage: { isEnglish: () => true, t: (label) => label } };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../explanations.js"), "utf8"), { window: browser });
const { explain } = browser.StickerExplanations;

function scenarios(overrides = {}) {
  const inputs = { ...defaults, ...overrides };
  const result = calculate(inputs);
  return result.scenarios.map((item) => ({ ...item, method: item.key, months: result.months, distance: result.distance, inputs }));
}

test("purchase explanations use the eligible trade deduction and reported cash flow", () => {
  const [cash, finance] = scenarios({ tradeInValue: 4000, tradeInTaxDeduction: 6000, loanRate: 0, initialCosts: 1200 });
  assert.match(explain(cash, "tax")[0], /\$38,000 − \$4,000/);
  assert.match(explain(finance, "payment")[0], /÷ 60 mo/);
  assert.match(explain(finance, "upfront")[0], /\$6,000 \+ \$1,200/);
  assert.match(explain(cash, "monthly")[0], /÷ 36 mo/);
});

test("loan and first-year registration explanations reconcile the updated amounts", () => {
  const [cash, finance, lease] = scenarios({
    price: 30000, purchaseTax: 8.5, purchaseFees: 500, dealerTotal: 33700,
    registration: 600, firstRegistration: 600, loanRate: 6, apr: 7, ownershipTax: 120,
  });
  assert.equal(explain(cash, "purchaseSubtotal")[0], "$30,000 + $2,550 + $500 + $600");
  assert.equal(explain(cash, "quoteDifference")[0], "|$33,700 − $33,650|");
  assert.match(explain(finance, "payment")[1], /contract interest rate 6%/);
  assert.equal(explain(finance, "financedRegistration")[0], "$600");
  assert.equal(explain(finance, "principal")[0], "$30,000 + $2,550 + $500 + $600 − $6,000");
  assert.equal(explain(cash, "registration")[0], "$600 + $600 × 24 ÷ 12 + $120 × 36 ÷ 12");
  assert.equal(explain(cash, "registration", { stage: "drive" })[0], "$600 × 24 ÷ 12 + $120 × 36 ÷ 12");
  assert.equal(explain(lease, "firstRegistration", { stage: "start" })[0], "$600 × 1");
});

test("lease explanations follow the contract tax inputs and the selected period", () => {
  const [, , lease] = scenarios({ months: 48, leaseTerm: 24, leaseTaxTiming: "manual", leaseFixedTax: 300 });
  assert.match(explain(lease, "tax")[0], /2 × \$300 \+ 48 × \$0/);
  assert.match(explain(lease, "leasePayment", { stage: "drive" })[0], /× 47/);
  assert.match(explain(lease, "interest")[0], /included in the dealer/);
  assert.match(explain(lease, "taxes", { averaged: true })[0], /÷ 48 mo/);
});

test("fuel explanations use the current powertrain and mileage", () => {
  const [electric] = scenarios({ engine: "electric", kwh: 29, electricPrice: 0.2, miles: 6000, months: 24 });
  const [gas] = scenarios({ mpg: 40, gasPrice: 4, miles: 8000, months: 12 });
  assert.equal(explain(electric, "fuel")[0], "12,000 mi ÷ 100 × 29 kWh × $0.2");
  assert.equal(explain(gas, "fuel")[0], "8,000 mi ÷ 40 MPG × $4");
});

test("buyout explanations distinguish the leasing and ownership periods and new loan", () => {
  const [, , lease] = scenarios({
    months: 60, leaseTerm: 36, leaseEndAction: "buyout", leaseDown: 1000, leasePayment: 400,
    buyoutPrice: 20000, buyoutResale: 15000, buyoutTaxRate: 8, buyoutFees: 300,
    buyoutMethod: "finance", buyoutDown: 4000, buyoutLoanRate: 6, buyoutLoanTerm: 36, buyoutLoanFees: 300,
    insurance: 1200, buyoutInsurance: 1800,
  });
  assert.equal(explain(lease, "vehicle")[0], "1 × $1,000 + 36 × ($400 − $0) + $20,000 − $15,000");
  assert.match(explain(lease, "leasePayment", { stage: "drive" })[0], /× 35$/);
  assert.equal(explain(lease, "buyoutTax")[0], "$20,000 × 8%");
  assert.equal(explain(lease, "buyoutTotal")[0], "$20,000 + $1,600 + $300 + $300");
  assert.equal(explain(lease, "buyoutPrincipal")[0], "$20,000 + $1,600 + $300 + $300 − $4,000");
  assert.match(explain(lease, "buyoutPayment")[1], /contract interest rate 6%/);
  assert.match(explain(lease, "buyoutLoanPayment", { stage: "drive" })[0], /× 24$/);
  assert.equal(explain(lease, "insurance")[0], "$1,200 × 36 ÷ 12 + $1,800 × 24 ÷ 12");
  assert.equal(explain(lease, "resale")[0], "$15,000");
});
