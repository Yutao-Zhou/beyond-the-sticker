(function () {
  "use strict";

  const defaults = Object.freeze({
    price: 38000, resale: 22000, months: 36, miles: 12000,
    capitalRate: 5, purchaseTax: 8.5, purchaseFees: 550, purchaseRebate: 0, initialCosts: 0,
    tradeInValue: 0, tradeInPayoff: 0, tradeInTaxDeduction: 0, tradeInDebt: "cash",
    down: 6000, loanRate: 5.49, apr: null, loanTerm: 60, loanFees: 0,
    leaseTerm: 36, leaseMode: "quote", leasePayment: 489, leaseDown: 2500,
    msrp: 40000, residual: 59, moneyFactor: 0.0021,
    acquisition: 695, disposition: 395, leaseTax: 8.5, leaseTaxTiming: "monthly", leaseFixedTax: 0,
    leaseMiles: 12000, overage: 0.25, leaseWear: 0, exitFee: null,
    leaseEndAction: "return", buyoutPrice: null, buyoutResale: null, buyoutTaxRate: 8.5, buyoutTaxAmount: null, buyoutFees: 300,
    buyoutMethod: "cash", buyoutDown: 0, buyoutLoanRate: 6, buyoutLoanTerm: 36, buyoutLoanFees: 0,
    buyoutInsurance: null, buyoutMaintenance: null,
    insurance: 1650, leaseInsurance: null, maintenance: 750, leaseMaintenance: null,
    registration: 350, firstRegistration: null, registrationPayment: "financed", ownershipTax: 0, other: 0,
    engine: "gas", mpg: 30, gasPrice: 3.8, kwh: 30, electricPrice: 0.19,
  });

  const sum = (values) => values.reduce((total, value) => total + value, 0);

  function loanSchedule(principal, annualInterestRate, term, months) {
    const rate = annualInterestRate / 1200;
    const payment = rate === 0 ? principal / term : (principal * rate) / -Math.expm1(-term * Math.log1p(rate));
    let balance = principal;
    let interest = 0;
    const payments = [];
    for (let month = 1; month <= Math.min(term, months); month++) {
      const charge = balance * rate;
      const due = month === term ? balance + charge : Math.min(payment, balance + charge);
      balance = Math.max(0, balance + charge - due);
      interest += charge;
      payments.push(due);
    }
    return { payment, payments, balance, interest };
  }

  function purchaseQuote(p) {
    const priceAfterRebate = Math.max(0, p.price - p.purchaseRebate);
    const taxDeduction = Math.min(p.tradeInTaxDeduction, p.tradeInValue, p.price);
    const purchaseTax = (p.price - taxDeduction) * p.purchaseTax / 100;
    const firstRegistration = p.firstRegistration ?? 0;
    const purchaseTotal = priceAfterRebate + purchaseTax + p.purchaseFees + firstRegistration;
    return { priceAfterRebate, taxDeduction, purchaseTax, firstRegistration, purchaseTotal };
  }

  function calculate(inputs = {}) {
    const p = { ...defaults, ...inputs };
    const months = p.months;
    const monthlyGrowth = Math.log1p(p.capitalRate / 100) / 12;
    const distance = p.miles * months / 12;
    const fuel = p.engine === "gas" ? p.miles / p.mpg * p.gasPrice : p.miles / 100 * p.kwh * p.electricPrice;
    const equity = p.tradeInValue - p.tradeInPayoff;
    const { priceAfterRebate, taxDeduction, purchaseTax, firstRegistration, purchaseTotal } = purchaseQuote(p);
    const tradeIn = {
      value: p.tradeInValue, payoff: p.tradeInPayoff, equity,
      taxSavings: taxDeduction * p.purchaseTax / 100,
    };
    const registrationFinanced = p.registrationPayment === "financed" ? firstRegistration : 0;
    const registrationPaidAtPickup = firstRegistration - registrationFinanced;
    const financeTotal = purchaseTotal + p.loanFees - registrationPaidAtPickup;
    const appliedEquity = Math.min(Math.max(equity, 0), financeTotal);
    const rolledDebt = p.tradeInDebt === "roll" ? Math.max(-equity, 0) : 0;
    const financeCashAdjustment = appliedEquity - rolledDebt - equity;
    const financingAfterTrade = financeTotal - appliedEquity + rolledDebt;
    const actualDown = Math.min(p.down, financingAfterTrade);
    const principal = financingAfterTrade - actualDown;
    // Older direct callers supplied the contract rate under the key "apr".
    const loanRate = inputs.loanRate ?? inputs.apr ?? defaults.loanRate;
    const loan = loanSchedule(principal, loanRate, p.loanTerm, months);
    const discountNotes = p.down > actualDown ? ["现金首付已调低至实际应付金额。"] : [];
    const cashEvents = [
      { month: 0, phase: "start", items: { purchase: priceAfterRebate, purchaseTax, purchaseFees: p.purchaseFees, firstRegistration, initialCosts: p.initialCosts, tradeInCash: -equity } },
      { month: months, phase: "end", items: { resale: -p.resale } },
    ];
    const loanEvents = [
      { month: 0, phase: "start", items: { loanDown: actualDown, firstRegistration: registrationPaidAtPickup, initialCosts: p.initialCosts, tradeInCash: financeCashAdjustment } },
      ...loan.payments.map((payment, index) => ({ month: index + 1, phase: "drive", items: { loanPayment: payment } })),
      { month: months, phase: "end", items: { payoff: loan.balance, resale: -p.resale } },
    ];

    function finish(key, events, parts, terms, notes = []) {
      const isLease = key === "lease";
      const insurance = isLease ? p.leaseInsurance ?? p.insurance : p.insurance;
      const maintenance = isLease ? p.leaseMaintenance ?? p.maintenance : p.maintenance;
      const buyout = terms.buyoutCalculation;
      const ownedMonths = buyout?.ownershipMonths ?? 0;
      const beforeBuyoutMonths = months - ownedMonths;
      const ownedInsurance = buyout ? p.buyoutInsurance ?? insurance : insurance;
      const ownedMaintenance = buyout ? p.buyoutMaintenance ?? maintenance : maintenance;
      const registrationPeriod = isLease && !buyout ? p.leaseTerm : months;
      const signingCount = Math.ceil(months / registrationPeriod);
      const firstYearSpecified = p.firstRegistration != null;
      const coveredMonths = firstYearSpecified
        ? (signingCount - 1) * Math.min(12, registrationPeriod) + Math.min(12, months - (signingCount - 1) * registrationPeriod)
        : 0;
      const renewalMonths = months - coveredMonths;
      const initialRegistrationTotal = firstRegistration * signingCount;
      const registration = initialRegistrationTotal + (p.registration * renewalMonths + p.ownershipTax * months) / 12;
      const breakdown = {
        ...parts, insurance: (insurance * beforeBuyoutMonths + ownedInsurance * ownedMonths) / 12,
        maintenance: (maintenance * beforeBuyoutMonths + ownedMaintenance * ownedMonths) / 12,
        fuel: fuel * months / 12, registration, other: p.other * months / 12,
      };
      const operating = Array.from({ length: months }, (_, index) => ({
        month: index + 1, phase: "drive", items: {
          insurance: (index < beforeBuyoutMonths ? insurance : ownedInsurance) / 12,
          maintenance: (index < beforeBuyoutMonths ? maintenance : ownedMaintenance) / 12,
          fuel: fuel / 12,
          registration: (p.ownershipTax + (firstYearSpecified && index % registrationPeriod < 12 ? 0 : p.registration)) / 12,
          other: p.other / 12,
        },
      }));
      const timeline = { start: {}, drive: {}, end: {} };
      let cashOutlay = 0;
      // Use the old car's net value at signing to convert the cash flows to economic costs.
      let opportunity = equity * Math.expm1(months * monthlyGrowth);
      for (const { month, phase, items } of [...events, ...operating]) {
        const amount = sum(Object.values(items));
        cashOutlay += amount;
        opportunity += amount * Math.expm1((months - month) * monthlyGrowth);
        for (const [item, value] of Object.entries(items)) {
          if (value !== 0) timeline[phase][item] = (timeline[phase][item] ?? 0) + value;
        }
      }
      breakdown.opportunity = opportunity;
      const nominal = cashOutlay + equity;
      const total = nominal + opportunity;
      const chart = {
        vehicle: breakdown.vehicle,
        capital: (breakdown.interest ?? 0) + breakdown.opportunity,
        operations: breakdown.insurance + breakdown.maintenance + breakdown.fuel + breakdown.other + (breakdown.initialCosts ?? 0),
        taxes: breakdown.tax + breakdown.fees + breakdown.registration,
      };
      return {
        key, available: true, total, nominal, cashOutlay, monthly: total / months, perMile: distance ? total / distance : null,
        breakdown, chart, timeline, notes,
        registrationCalculation: { signingCount, renewalMonths, initialTotal: initialRegistrationTotal, financed: key === "finance" ? registrationFinanced : 0 },
        ...terms,
      };
    }

    const vehicle = priceAfterRebate - p.resale;
    const cash = finish("cash", cashEvents, { vehicle, interest: 0, tax: purchaseTax, fees: p.purchaseFees, initialCosts: p.initialCosts }, {
      upfront: purchaseTotal + p.initialCosts - equity, payment: null, endValue: p.resale, balance: 0, tradeIn,
    });
    const finance = finish("finance", loanEvents, { vehicle, interest: loan.interest, tax: purchaseTax, fees: p.purchaseFees + p.loanFees, initialCosts: p.initialCosts }, {
      upfront: actualDown + registrationPaidAtPickup + p.initialCosts + financeCashAdjustment, payment: loan.payment, endValue: p.resale, balance: loan.balance, principal, loanRate,
      tradeIn: { ...tradeIn, appliedEquity, rolledDebt },
    }, discountNotes);

    const wantsBuyout = p.leaseEndAction === "buyout";
    const leaseMonths = wantsBuyout ? p.leaseTerm : months;
    const cycles = Math.ceil(leaseMonths / p.leaseTerm);
    const isPartial = leaseMonths % p.leaseTerm !== 0;
    const residualValue = p.msrp * p.residual / 100;
    const capCost = Math.max(0, p.price - p.leaseDown);
    const rentCharge = p.leaseMode === "quote" ? null : (capCost + residualValue) * p.moneyFactor;
    const leaseBase = rentCharge === null ? p.leasePayment : (capCost - residualValue) / p.leaseTerm + rentCharge;
    const buyoutPrice = p.buyoutPrice ?? (p.leaseMode === "estimate" ? residualValue : null);
    let issue;
    if (p.leaseMode === "estimate" && (p.leaseDown > p.price || leaseBase < 0)) {
      issue = "估算月租为负数或租赁首付超过车价。请检查残值与首付，或输入报价月租。";
    } else if (wantsBuyout && months < p.leaseTerm) {
      issue = "到期买断需要比较期至少达到单次租期。请在对比页调整比较期。";
    } else if (wantsBuyout && (buyoutPrice == null || p.buyoutResale == null)) {
      issue = "请填写到期买断价及比较期末车辆估值。";
    } else if (isPartial && p.exitFee === null) {
      issue = "比较期落在租约中途。请输入提前解约结清额，或把比较期改成租期的整数倍。";
    }
    const scenarios = [cash, finance];
    if (issue) {
      scenarios.push({ key: "lease", available: false, notes: [issue] });
      return { scenarios, months, distance };
    }

    const leaseRate = p.leaseTax / 100;
    const monthlyTax = p.leaseTaxTiming === "monthly" ? leaseBase * leaseRate : 0;
    const prepaidTax = p.leaseTaxTiming === "manual" ? p.leaseFixedTax : p.leaseDown * leaseRate +
      (p.leaseTaxTiming === "upfront" ? leaseBase * p.leaseTerm * leaseRate : 0);
    const signing = p.leaseDown + p.acquisition + prepaidTax + firstRegistration;
    const leaseEvents = [];
    let leaseFees = p.acquisition * cycles;
    for (let cycle = 0; cycle < cycles; cycle++) {
      const start = p.leaseTerm * cycle;
      const used = Math.min(p.leaseTerm, leaseMonths - start);
      leaseEvents.push({ month: start, phase: start === 0 ? "start" : "drive", items: {
        leaseDown: p.leaseDown, acquisition: p.acquisition, leasePrepaidTax: prepaidTax, firstRegistration, tradeInCash: cycle === 0 ? -equity : 0,
      } });
      for (let month = start; month < start + used; month++) {
        leaseEvents.push({ month, phase: month === 0 ? "start" : "drive", items: { leasePayment: leaseBase + monthlyTax } });
      }
      if (!wantsBuyout) {
        const mileageCharge = Math.max(0, p.miles - p.leaseMiles) * p.leaseTerm / 12 * p.overage;
        const closing = used === p.leaseTerm ? { disposition: p.disposition, mileageCharge, wear: p.leaseWear } : { earlyExit: p.exitFee };
        const end = start + used;
        leaseEvents.push({ month: end, phase: end === months ? "end" : "drive", items: closing });
        leaseFees += sum(Object.values(closing));
      }
    }
    const leaseNotes = [];
    if (cycles > 1) leaseNotes.push(`按相同报价连续签约 ${cycles} 次。`);
    if (isPartial) leaseNotes.push("最后一份租约按输入的结清额提前结束。");
    let buyoutCalculation = null;
    if (wantsBuyout) {
      const financed = p.buyoutMethod === "finance";
      const tax = p.buyoutTaxAmount ?? buyoutPrice * p.buyoutTaxRate / 100;
      const loanFees = financed ? p.buyoutLoanFees : 0;
      const total = buyoutPrice + tax + p.buyoutFees + loanFees;
      const cashDue = financed ? Math.min(p.buyoutDown, total) : total;
      const principal = total - cashDue;
      const ownershipMonths = months - p.leaseTerm;
      const buyoutLoan = financed
        ? loanSchedule(principal, p.buyoutLoanRate, p.buyoutLoanTerm, ownershipMonths)
        : { payment: null, payments: [], balance: 0, interest: 0 };
      const items = financed ? { buyoutDown: cashDue } : { buyoutPrice, buyoutTax: tax, buyoutFees: p.buyoutFees };
      leaseEvents.push({ month: p.leaseTerm, phase: p.leaseTerm === months ? "end" : "drive", items });
      leaseEvents.push(...buyoutLoan.payments.map((payment, index) => ({
        month: p.leaseTerm + index + 1, phase: "drive", items: { buyoutLoanPayment: payment },
      })));
      leaseEvents.push({ month: months, phase: "end", items: { payoff: buyoutLoan.balance, resale: -p.buyoutResale } });
      buyoutCalculation = {
        month: p.leaseTerm, ownershipMonths, method: p.buyoutMethod, price: buyoutPrice, tax,
        fees: p.buyoutFees, loanFees, total, cashDue, principal, payment: buyoutLoan.payment,
        interest: buyoutLoan.interest, balance: buyoutLoan.balance, resale: p.buyoutResale,
      };
      if (financed && p.buyoutDown > cashDue) leaseNotes.push("买断现金首付已调低至实际应付金额。");
    }
    const leaseVehicle = p.leaseDown * cycles + (leaseBase - (rentCharge ?? 0)) * leaseMonths +
      (buyoutCalculation ? buyoutCalculation.price - buyoutCalculation.resale : 0);
    const leaseInterest = rentCharge === null && buyoutCalculation?.method !== "finance" ? null
      : (rentCharge ?? 0) * leaseMonths + (buyoutCalculation?.interest ?? 0);
    const leaseTax = prepaidTax * cycles + monthlyTax * leaseMonths + (buyoutCalculation?.tax ?? 0);
    leaseFees += (buyoutCalculation?.fees ?? 0) + (buyoutCalculation?.loanFees ?? 0);
    scenarios.push(finish("lease", leaseEvents, { vehicle: leaseVehicle, interest: leaseInterest, tax: leaseTax, fees: leaseFees }, {
      upfront: signing + leaseBase + monthlyTax - equity, payment: leaseBase + monthlyTax,
      endValue: buyoutCalculation?.resale ?? 0, balance: buyoutCalculation?.balance ?? 0, endsEarly: isPartial,
      tradeIn: { value: tradeIn.value, payoff: tradeIn.payoff, equity },
      leaseCalculation: { cycles, months: leaseMonths, residualValue, capCost, rentCharge, basePayment: leaseBase, monthlyTax, prepaidTax },
      buyoutCalculation,
    }, leaseNotes));
    return { scenarios, months, distance };
  }

  const model = { calculate, defaults, loanSchedule, purchaseQuote };
  if (typeof module === "object" && module.exports) module.exports = model;
  else window.AutoLedger = model;
})();
