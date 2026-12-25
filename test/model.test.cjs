const test = require("node:test");
const assert = require("node:assert/strict");
const { calculate, defaults, purchaseQuote } = require("../model.js");

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-6, `Expected ${expected}, got ${actual}`);
}

const noRunningCosts = { miles: 0, insurance: 0, maintenance: 0, registration: 0 };

test("dealer subtotal uses the modeled rebate and tax deduction before trade equity and loan fees", () => {
  const inputs = {
    ...defaults, price: 25000, purchaseRebate: 2000, purchaseTax: 8.5, purchaseFees: 650,
    tradeInValue: 5000, tradeInPayoff: 3000, tradeInTaxDeduction: 6000,
    loanFees: 450, initialCosts: 200, registration: 400,
  };
  const quote = purchaseQuote(inputs);
  const [cash, finance] = calculate(inputs).scenarios;
  near(quote.purchaseTax, 1700);
  near(quote.purchaseTotal, 25350);
  near(cash.upfront, quote.purchaseTotal + inputs.initialCosts - cash.tradeIn.equity);
  near(finance.principal + inputs.down + finance.tradeIn.appliedEquity, quote.purchaseTotal + inputs.loanFees);
});

test("contract interest controls payments independently of disclosed APR and financed fees", () => {
  const inputs = { price: 30000, down: 0, purchaseTax: 0, purchaseFees: 0, loanFees: 900,
    loanTerm: 60, loanRate: 6, apr: 7 };
  const loan = calculate(inputs).scenarios[1];
  const otherApr = calculate({ ...inputs, apr: 12 }).scenarios[1];
  near(loan.principal, 30900);
  near(loan.payment, 597.3835672593227);
  near(otherApr.payment, loan.payment);
  near(otherApr.total, loan.total);
  const zeroRate = calculate({ ...inputs, loanRate: 0 }).scenarios[1];
  near(zeroRate.payment, 515);
  near(zeroRate.breakdown.interest, 0);
});

test("dealer registration reconciles the cash quote and can be paid or financed without double counting", () => {
  const inputs = { ...defaults, ...noRunningCosts, price: 30000, resale: 0, purchaseTax: 8.5, purchaseFees: 500,
    registration: 600, firstRegistration: 600, loanRate: 0, capitalRate: 0, months: 36 };
  const quote = purchaseQuote(inputs);
  const [cash, financed] = calculate(inputs).scenarios;
  const [, paid] = calculate({ ...inputs, registrationPayment: "cash" }).scenarios;
  near(quote.purchaseTotal, 33650);
  near(cash.upfront, 33650);
  near(cash.timeline.start.firstRegistration, 600);
  near(cash.timeline.drive.registration, 1200);
  near(cash.breakdown.registration, 1800);
  near(financed.principal, quote.purchaseTotal - inputs.down);
  near(financed.upfront, inputs.down);
  near(financed.registrationCalculation.financed, 600);
  near(paid.principal, financed.principal - 600);
  near(paid.upfront, inputs.down + 600);
  near(paid.timeline.start.firstRegistration, 600);
  for (const scenario of [cash, financed, paid]) {
    near(scenario.breakdown.registration, 1800);
    near(scenario.total, cash.total);
    near(Object.values(scenario.chart).reduce((total, value) => total + value, 0), scenario.total);
    near(Object.values(scenario.timeline.start).reduce((total, value) => total + value, 0), scenario.upfront);
  }
});

test("initial registration is paid in full for short ownership, and blank or zero are distinct", () => {
  const inputs = { ...noRunningCosts, months: 6, registration: 600, ownershipTax: 120, capitalRate: 10 };
  const ordinary = calculate(inputs).scenarios[0];
  const paid = calculate({ ...inputs, firstRegistration: 600 }).scenarios[0];
  const free = calculate({ ...inputs, firstRegistration: 0 }).scenarios[0];
  near(paid.upfront - ordinary.upfront, 600);
  near(paid.breakdown.registration, 660);
  near(paid.timeline.drive.registration, 60);
  near(ordinary.breakdown.registration, 360);
  near(free.breakdown.registration, 60);
  const noRegistration = calculate({ ...inputs, registration: 0 }).scenarios[0];
  near(paid.total - noRegistration.total, 600 * Math.sqrt(1.1));
});

test("each replacement lease registers once and only charges uncovered renewal months", () => {
  const inputs = { ...noRunningCosts, months: 48, leaseTerm: 24, registration: 300,
    firstRegistration: 600, ownershipTax: 120, capitalRate: 0 };
  const lease = calculate(inputs).scenarios[2];
  near(lease.timeline.start.firstRegistration, 600);
  near(lease.timeline.drive.firstRegistration, 600);
  near(lease.timeline.drive.registration, 1080);
  near(lease.breakdown.registration, 2280);
  near(lease.registrationCalculation.renewalMonths, 24);
  near(lease.upfront - calculate({ ...inputs, firstRegistration: null }).scenarios[2].upfront, 600);
  near(Object.values(lease.chart).reduce((total, value) => total + value, 0), lease.total);
  const partial = calculate({ ...inputs, months: 32, exitFee: 0 }).scenarios[2];
  near(partial.registrationCalculation.renewalMonths, 12);
  near(partial.breakdown.registration, 1820);
});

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

test("inspection and initial repairs are paid once at pickup for a used cash or financed purchase", () => {
  const inputs = { months: 24, leaseTerm: 24, capitalRate: 10, tradeInValue: 5000, tradeInPayoff: 2500 };
  const baseline = calculate(inputs).scenarios;
  const [cash, finance, lease] = calculate({ ...inputs, initialCosts: 1200 }).scenarios;
  for (const [index, scenario] of [cash, finance].entries()) {
    near(scenario.timeline.start.initialCosts, 1200);
    near(scenario.upfront - baseline[index].upfront, 1200);
    near(scenario.breakdown.initialCosts, 1200);
    near(scenario.chart.operations - baseline[index].chart.operations, 1200);
    near(scenario.total - baseline[index].total, 1452);
  }
  near(finance.principal, baseline[1].principal);
  near(finance.payment, baseline[1].payment);
  near(lease.total, baseline[2].total);
});

test("positive trade-in equity reduces cash due or principal, with a separate tax deduction", () => {
  const terms = { ...noRunningCosts, months: 12, price: 20000, resale: 8000, purchaseFees: 0,
    purchaseTax: 10, down: 2000, apr: 0, capitalRate: 0, tradeInValue: 8000, tradeInPayoff: 3000 };
  near(calculate(terms).scenarios[0].breakdown.tax, 2000);
  const [cash, loan] = calculate({ ...terms, tradeInTaxDeduction: 6000 }).scenarios;
  near(cash.tradeIn.equity, 5000);
  near(cash.tradeIn.taxSavings, 600);
  near(cash.upfront, 16400);
  near(cash.timeline.start.tradeInCash, -5000);
  near(loan.principal, 14400);
  near(loan.upfront, 2000);
  near(cash.total, 13400);
  near(loan.total, cash.total);
  near(loan.nominal, loan.cashOutlay + loan.tradeIn.equity);
});

test("negative equity can be settled upfront or rolled into the new loan", () => {
  const terms = { ...noRunningCosts, months: 12, loanTerm: 12, price: 20000, resale: 0,
    purchaseTax: 0, purchaseFees: 0, down: 2000, apr: 12, capitalRate: 0, tradeInValue: 8000, tradeInPayoff: 11000 };
  const [cash, paid] = calculate(terms).scenarios;
  const [, rolled] = calculate({ ...terms, tradeInDebt: "roll" }).scenarios;
  near(cash.upfront, 23000);
  near(cash.total, 20000);
  near(paid.upfront, 5000);
  near(paid.principal, 18000);
  near(rolled.upfront, 2000);
  near(rolled.principal, 21000);
  near(rolled.tradeIn.rolledDebt, 3000);
  assert.ok(rolled.payment > paid.payment);
  near(rolled.total - paid.total, rolled.breakdown.interest - paid.breakdown.interest);
});

test("trade-in equity above the full balance is cash back and tax cannot go below zero", () => {
  const [cash, loan] = calculate({ ...noRunningCosts, months: 12, price: 6000, resale: 0, purchaseTax: 10,
    purchaseFees: 0, down: 1000, capitalRate: 10, tradeInValue: 10000, tradeInTaxDeduction: 12000 }).scenarios;
  near(cash.upfront, -4000);
  near(loan.upfront, -4000);
  near(loan.principal, 0);
  near(cash.breakdown.tax, 0);
  near(cash.total, 6600);
  near(loan.total, cash.total);
});

test("lease trade-in affects cash at the first signing only and does not double count the equity", () => {
  const terms = { months: 72, leaseTerm: 36, leaseDown: 2500, leaseMode: "quote", capitalRate: 10 };
  const original = calculate(terms).scenarios[2];
  const lease = calculate({ ...terms, tradeInValue: 10000, tradeInPayoff: 7000 }).scenarios[2];
  near(lease.upfront, original.upfront - 3000);
  near(lease.cashOutlay, original.cashOutlay - 3000);
  near(lease.payment, original.payment);
  near(lease.timeline.start.tradeInCash, -3000);
  assert.equal(lease.timeline.drive.tradeInCash, undefined);
  near(lease.total, original.total);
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
