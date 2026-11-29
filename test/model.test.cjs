const test = require("node:test");
const assert = require("node:assert/strict");
const { calculate } = require("../model.js");

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-6, `Expected ${expected}, got ${actual}`);
}

const noRunningCosts = { miles: 0, insurance: 0, maintenance: 0, registration: 0 };

test("scenario breakdowns reconcile to the future value of their cash flows", () => {
  for (const scenario of calculate().scenarios) {
    near(Object.values(scenario.breakdown).reduce((sum, value) => sum + (value ?? 0), 0), scenario.total);
    near(Object.values(scenario.chart).reduce((sum, value) => sum + value, 0), scenario.total);
    near(scenario.total, scenario.monthly * 36);
    near(scenario.total, scenario.perMile * 36000);
  }
});

test("zero-interest financing with a payoff has the same nominal cost as cash", () => {
  const [cash, finance] = calculate({ apr: 0, capitalRate: 0 }).scenarios;
  near(cash.total, 32590);
  near(finance.total, cash.total);
  near(finance.balance, 14312);
  near(finance.breakdown.opportunity, 0);
});

test("cash outlay grows to the end of the comparison, with resale credited at the end", () => {
  const [cash] = calculate({ ...noRunningCosts, months: 24, price: 10000, purchaseTax: 0, purchaseFees: 0, resale: 7000, capitalRate: 10 }).scenarios;
  near(cash.total, 5100);
  near(cash.breakdown.opportunity, 2100);
  assert.equal(cash.perMile, null);
});

test("standard amortization accounts for the loan balance when the car is sold", () => {
  const [, loan] = calculate().scenarios;
  near(loan.payment, 683.2744453547822);
  near(loan.balance, 15496.856557980822);
  near(loan.breakdown.interest, 4314.736590752975);
  near(calculate({ loanTerm: 24 }).scenarios[1].balance, 0);
});

test("a lease charges the first payment once and applies overage each completed term", () => {
  const [, , lease] = calculate({ ...noRunningCosts, miles: 15000, mpg: 30, gasPrice: 0, months: 48, leaseTerm: 24,
    capitalRate: 0, leaseDown: 2000, leasePayment: 400, acquisition: 600, disposition: 300, leaseTax: 10, leaseMiles: 12000, overage: 0.25 }).scenarios;
  near(lease.upfront, 3240);
  near(lease.total, 30320);
});

test("an incomplete lease needs an explicit payoff and uses it instead of normal return fees", () => {
  const p = { ...noRunningCosts, months: 12, leaseTerm: 36, capitalRate: 0, leaseDown: 0, acquisition: 0, leasePayment: 300, leaseTax: 0, disposition: 1000 };
  assert.equal(calculate(p).scenarios[2].available, false);
  near(calculate({ ...p, exitFee: 500 }).scenarios[2].total, 4100);
  near(calculate({ ...p, exitFee: 0 }).scenarios[2].total, 3600);
});

test("estimated lease payments break out the finance charge and handle fixed tax", () => {
  const [, , lease] = calculate({ ...noRunningCosts, months: 24, leaseTerm: 24, capitalRate: 0, price: 20000, msrp: 25000,
    residual: 60, leaseDown: 0, acquisition: 0, disposition: 0, leaseMode: "estimate", moneyFactor: 0.002,
    leaseTaxTiming: "manual", leaseFixedTax: 480 }).scenarios;
  near(lease.breakdown.interest, 1680);
  near(lease.breakdown.vehicle, 5000);
  near(lease.total, 7160);
});

test("electric costs and lease-specific operating expenses follow the comparison period", () => {
  const [cash, , lease] = calculate({ months: 24, leaseTerm: 24, engine: "electric", miles: 10000, kwh: 30,
    electricPrice: 0.2, leaseInsurance: 1900, leaseMaintenance: 200 }).scenarios;
  near(cash.breakdown.fuel, 1200);
  near(lease.breakdown.fuel, 1200);
  near(lease.breakdown.insurance, 3800);
  near(lease.breakdown.maintenance, 400);
});

test("route stages reconcile with nominal cash flow and preserve the sale credit", () => {
  for (const scenario of calculate().scenarios) {
    const stages = Object.values(scenario.timeline).flatMap(Object.values);
    near(stages.reduce((total, value) => total + value, 0), scenario.nominal);
    near(Object.values(scenario.timeline.start).reduce((total, value) => total + value, 0), scenario.upfront);
  }
  const [cash, finance, lease] = calculate().scenarios;
  near(cash.timeline.end.resale, -22000);
  near(finance.timeline.end.payoff, finance.balance);
  near(lease.timeline.start.leasePayment, lease.payment);
  near(lease.timeline.drive.leasePayment, lease.payment * 35);
});

test("lease renewals belong on the road and early termination belongs at the end", () => {
  const [, , lease] = calculate({ months: 32, leaseTerm: 24, exitFee: 400, miles: 15000 }).scenarios;
  near(lease.timeline.drive.leaseDown, 2500);
  near(lease.timeline.drive.mileageCharge, 1500);
  near(lease.timeline.drive.disposition, 395);
  near(lease.timeline.end.earlyExit, 400);
  assert.equal(lease.timeline.end.disposition, undefined);
});
