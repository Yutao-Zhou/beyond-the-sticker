"use strict";

window.StickerExplanations = (() => {
  const { isEnglish, t } = window.StickerLanguage;
  const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 6 });
  const text = (chinese, english) => isEnglish() ? english : chinese;
  const usd = (value) => currency.format(value ?? 0).replace("-", "−");
  const number = (value) => decimal.format(value);
  const sum = (values) => values.reduce((subtotal, value) => subtotal + value, 0);
  const sumMoney = (values) => {
    const nonzero = values.filter(Boolean);
    return nonzero.length ? nonzero.map((value, index) => index === 0 ? usd(value) : ` ${value < 0 ? "−" : "+"} ${usd(Math.abs(value))}`).join("") : usd(0);
  };
  const monthCount = (months) => text(`${months} 个月`, `${months} mo`);
  const miles = (distance) => text(`${number(distance)} 英里`, `${number(distance)} mi`);
  const rate = (value) => `${number(value)}%`;

  function explain(scenario, key, { stage, averaged, reference, labels } = {}) {
    const explanation = describe(scenario, key, stage, reference, labels);
    if (!averaged) return explanation;
    const [formula, detail] = explanation;
    return [
      `${usd(scenario.chart[key])} ÷ ${monthCount(scenario.months)}`,
      `${text("全期金额的计算", "Full-period calculation")}\n${formula}${detail ? `\n${detail}` : ""}`,
    ];
  }

  function describe(s, key, stage, reference, labels) {
    const p = s.inputs;
    const months = s.months;
    const b = s.breakdown;
    const lease = s.leaseCalculation;
    const trade = s.tradeIn;
    const registration = s.registrationCalculation;
    const at = (phase, item) => s.timeline[phase][item] ?? 0;
    const stageSum = (phase) => sum(Object.values(s.timeline[phase]));
    const acrossStages = (item) => sum([at("start", item), at("drive", item), at("end", item)]);
    const annualCost = (cost, zh, en) => [`${usd(cost)} × ${months} ÷ 12`, text(zh, en)];
    const given = (zh, en) => [text(zh, en)];

    switch (key) {
      case "distance":
        return [`${miles(p.miles)} × ${months} ÷ 12`, text("年行驶里程 × 比较期的年数。", "Annual mileage × the comparison period in years.")];
      case "stage":
      case "upfront": {
        const items = s.timeline[stage ?? "start"];
        const names = labels ? Object.keys(items).map((part) => t(labels[part])).join(text("、", ", ")) : "";
        const note = text("加总这个阶段的现金流，回款为负值。", "Add the cash flows for this stage. Money received reduces the total.");
        return [sumMoney(Object.values(items)), names ? `${names}\n${note}` : note];
      }
      case "difference":
        return [`${usd(reference.total)} − ${usd(s.total)}`, text("次低的全期成本减最低的全期成本。", "Second-lowest total cost minus the lowest total cost.")];
      case "total":
        return [sumMoney([s.nominal, b.opportunity]), text("名义总成本加上资金机会成本。", "Nominal cost plus the opportunity cost of the timed cash flows.")];
      case "monthly":
        return [`${usd(s.total)} ÷ ${monthCount(months)}`, text("全期真实成本平均分到每个月。", "True total cost spread over the comparison months.")];
      case "perMile":
        return [`${usd(s.total)} ÷ ${miles(s.distance)}`, text("全期真实成本除以预计总里程。", "True total cost divided by total projected miles.")];
      case "cashOutlay":
        return [sumMoney([stageSum("start"), stageSum("drive"), stageSum("end")]), text("提车、用车和期末三阶段的净现金支出合计。", "Net cash outlay across pickup, driving, and the end of the comparison.")];
      case "nominal":
        return [sumMoney([s.cashOutlay, trade.equity]), text("净现金支出加上交出去的旧车净值，金额尚未按时间折算。", "Net cash outlay plus the old car’s equity, before adjusting for the timing of payments.")];
      case "opportunity":
        return [text(`Σ 每月净支出 × [(1 + ${rate(p.capitalRate)})^(剩余月数 ÷ 12) − 1]`, `Σ monthly net outlay × [(1 + ${rate(p.capitalRate)})^(months remaining ÷ 12) − 1]`), text("每笔支出或回款按发生时间折算到比较期末。折抵净值在提车时计入。", "Each outflow or receipt is compounded from its date to the end of the comparison. Trade-in equity is included at pickup.")];
      case "purchase":
        return [`max(0, ${usd(p.price)} − ${usd(p.purchaseRebate)})`, text("购车成交价减购车优惠。", "Agreed purchase price less the purchase rebate, floored at zero.")];
      case "purchaseSubtotal": {
        const { priceAfterRebate, purchaseTax, firstRegistration } = window.AutoLedger.purchaseQuote(p);
        return [sumMoney([priceAfterRebate, purchaseTax, p.purchaseFees, firstRegistration]), text("优惠后车价加销售税、一次性购车杂费及单列的首年注册费。", "Price after rebates plus sales tax, one-time purchase fees, and separately entered first-year registration.")];
      }
      case "quoteDifference": {
        const { purchaseTotal } = window.AutoLedger.purchaseQuote(p);
        return [`|${usd(p.dealerTotal)} − ${usd(purchaseTotal)}|`, text("经销商报价总额与计算器落地价的绝对差额。", "Absolute difference between the dealer quote and the calculator out-the-door price.")];
      }
      case "vehicle":
        return lease
          ? [`${lease.cycles} × ${usd(p.leaseDown)} + ${months} × (${usd(lease.basePayment)} − ${usd(lease.rentCharge)})`, text("累计租赁首付加未税月租。估算模式已单列的融资费从月租中扣除。", "Total lease down payments plus pre-tax rent, less any rent charge shown separately in estimate mode.")]
          : [`max(0, ${usd(p.price)} − ${usd(p.purchaseRebate)}) − ${usd(p.resale)}`, text("购车成交价减优惠，再扣掉期末预计卖价。", "Agreed purchase price less the rebate, minus estimated resale proceeds.")];
      case "capital":
        return [sumMoney([b.interest, b.opportunity]), text("贷款利息或单列的租赁融资费，加资金机会成本。", "Loan interest or separately itemized lease rent charge, plus opportunity cost.")];
      case "operations":
        return [sumMoney([b.insurance, b.maintenance, b.fuel, b.other, b.initialCosts]), text("保险、保养、能源、其他日常费用及适用的初期整备费合计。", "Insurance, maintenance, energy, other running expenses, and any initial preparation costs.")];
      case "taxes":
        return [sumMoney([b.tax, b.fees, b.registration]), text("销售税、一次性杂费和注册持有费用合计。", "Sales tax, one-time fees, and registration or ownership charges.")];
      case "purchaseTax":
      case "tax": {
        if (lease) return [`${lease.cycles} × ${usd(lease.prepaidTax)} + ${months} × ${usd(lease.monthlyTax)}`, text("每份租约签约缴纳的税额，加上比较期内月租中包含的税。", "Tax paid at each signing plus tax collected with monthly payments during the comparison.")];
        const taxDeduction = Math.min(p.tradeInTaxDeduction, p.tradeInValue, p.price);
        return [`(${usd(p.price)} − ${usd(taxDeduction)}) × ${rate(p.purchaseTax)}`, text("优惠前成交价扣除符合条件的折抵额，再乘购车税率。", "Pre-rebate price minus the eligible trade-in deduction, multiplied by the sales tax rate.")];
      }
      case "fees":
        return lease
          ? [sumMoney([acrossStages("acquisition"), acrossStages("disposition"), acrossStages("mileageCharge"), acrossStages("wear"), acrossStages("earlyExit")]), text("签约费加适用的退车费、超里程、磨损或提前解约费。", "Acquisition fees plus applicable return, mileage, wear, or early termination charges.")]
          : [sumMoney([p.purchaseFees, s.method === "finance" ? p.loanFees : 0]), text("一次性购车杂费加适用的贷款手续费。", "One-time purchase fees plus any loan origination fee.")];
      case "insurance":
        return annualCost(s.method === "lease" ? p.leaseInsurance ?? p.insurance : p.insurance, "年保险费按比较月数折算。", "Annual insurance prorated over the comparison months.");
      case "maintenance":
        return annualCost(s.method === "lease" ? p.leaseMaintenance ?? p.maintenance : p.maintenance, "年度保养维修费按比较月数折算。", "Annual maintenance and repairs prorated over the comparison months.");
      case "other":
        return annualCost(p.other, "停车、过路等年度费用按比较月数折算。", "Annual parking, tolls, and other costs prorated over the comparison months.");
      case "fuel":
        return p.engine === "gas"
          ? [`${miles(s.distance)} ÷ ${number(p.mpg)} MPG × ${usd(p.gasPrice)}`, text("总里程除以油耗效率得到用油量，再乘每加仑油价。", "Total miles divided by fuel economy, multiplied by the price per gallon.")]
          : [`${miles(s.distance)} ÷ 100 × ${number(p.kwh)} kWh × ${usd(p.electricPrice)}`, text("每百英里耗电量乘以行驶距离和每千瓦时电价。", "Total hundreds of miles × energy per 100 miles × electricity price per kWh.")];
      case "registration": {
        const recurring = `${usd(p.registration)} × ${registration.renewalMonths} ÷ 12 + ${usd(p.ownershipTax)} × ${months} ÷ 12`;
        return stage
          ? [recurring, text("日常阶段计入后续注册费和比较期内的持有税。", "Driving costs include renewal registration and ownership taxes over the comparison period.")]
          : [`${usd(registration.initialTotal)} + ${recurring}`, text("首年注册费按每辆车计入一次。年注册费只按尚未覆盖的月份估算，持有税按整个比较期估算。", "Initial registration is counted once per vehicle. Annual registration is prorated over uncovered months, and ownership tax over the full comparison period.")];
      }
      case "firstRegistration":
        return [`${usd(p.firstRegistration)} × ${stage === "drive" ? registration.signingCount - 1 : 1}`, text("每辆车收取一次首年注册费，已覆盖首年注册费用。", "The first-year registration charge is paid once per vehicle and covers its first year.")];
      case "financedRegistration":
        return [usd(registration.financed), text("按选择将首年注册费计入贷款本金，随月供支付。", "The selected registration charge is added to the loan principal and paid through installments.")];
      case "principal":
        return [sumMoney([Math.max(0, p.price - p.purchaseRebate), b.tax, b.fees, registration.financed, trade.rolledDebt, -trade.appliedEquity, -at("start", "loanDown")]), text("优惠后车价、税费、选择融资的首年注册费和并入贷款的旧欠款，减掉折抵净值和现金首付。", "Net price, taxes, fees, financed initial registration, and rolled-in debt, less the trade-in credit and cash down payment.")];
      case "payoff":
        return s.method === "finance"
          ? [sumMoney([s.principal, b.interest, -at("drive", "loanPayment")]), text("初始本金加已计利息，减去比较期内已付的月供。", "Original principal plus accrued interest, less payments made by the end of the comparison.")]
          : given("此方案没有购车贷款余额。", "This plan has no purchase loan balance.");
      case "interest":
        if (lease) return lease.rentCharge === null
          ? given("使用经销商报价时，融资费已包含在月租里。", "The rent charge is included in the dealer’s quoted monthly payment.")
          : [`(${usd(lease.capCost)} + ${usd(lease.residualValue)}) × ${number(p.moneyFactor)} × ${months}`, text("调整后资本化成本加残值，乘 Money Factor 和比较月数。", "Adjusted cap cost plus residual value, multiplied by the money factor and comparison months.")];
        return s.method === "finance"
          ? [sumMoney([at("drive", "loanPayment"), s.balance, -s.principal]), text("已付月供加剩余贷款本金，减去原始本金。", "Payments made plus the remaining balance, less initial principal.")]
          : given("全款方案没有贷款利息。", "A cash purchase has no loan interest.");
      case "payment":
        if (lease) {
          const monthly = lease.rentCharge === null ? usd(lease.basePayment) : `(${usd(lease.capCost)} − ${usd(lease.residualValue)}) ÷ ${p.leaseTerm} + ${usd(lease.rentCharge)}`;
          return [`${monthly} + ${usd(lease.monthlyTax)}`, text("未税月租加随月租缴纳的税。", "Pre-tax monthly payment plus tax collected with each payment.")];
        }
        return s.loanRate === 0
          ? [`${usd(s.principal)} ÷ ${monthCount(p.loanTerm)}`, text("合同利率为 0% 时，贷款本金按月平均分摊。", "At a 0% contract interest rate, principal is spread evenly over the loan term.")]
          : [text(`${usd(s.principal)} × 月利率 ÷ [1 − (1 + 月利率)^−${p.loanTerm}]`, `${usd(s.principal)} × monthly rate ÷ [1 − (1 + monthly rate)^−${p.loanTerm}]`), text(`月利率是合同年利率 ${rate(s.loanRate)} ÷ 12。`, `Monthly rate is the contract interest rate ${rate(s.loanRate)} ÷ 12.`)];
      case "loanPayment":
        return [`${usd(s.payment)} × ${Math.min(months, p.loanTerm)}`, text("比较期内已付贷款月供之和，最多计到贷款还清。", "Total scheduled installments through the comparison end or loan payoff, whichever comes first.")];
      case "loanDown":
        return [`min(${usd(p.down)}, ${usd(s.principal + at("start", "loanDown"))})`, text("现金首付最多抵到折抵后应付的融资金额。", "Cash down payment is capped at the amount due after trade-in.")];
      case "tradeEquity":
        return [`${usd(trade.value)} − ${usd(trade.payoff)}`, text("经销商折抵价减旧车贷款结清额。", "Dealer trade-in offer less the old loan payoff.")];
      case "tradeShortfall":
        return [`${usd(trade.payoff)} − ${usd(trade.value)}`, text("旧车贷款结清额减折抵价。", "Old loan payoff less the trade-in offer.")];
      case "tradeInCash":
        return s.method === "finance"
          ? [sumMoney([trade.appliedEquity, -trade.rolledDebt, -trade.equity]), text("旧车净值中未用来调整新贷款的部分，在提车时用现金结算。", "The portion of trade-in equity not applied to the loan is settled in cash at pickup.")]
          : [`${usd(trade.payoff)} − ${usd(trade.value)}`, text("用旧贷款结清额减折抵价，得到提车现金调整。", "Old loan payoff minus the trade-in offer gives the cash adjustment at pickup.")];
      case "taxSavings": {
        const deduction = Math.min(p.tradeInTaxDeduction, p.tradeInValue, p.price);
        return [`${usd(deduction)} × ${rate(p.purchaseTax)}`, text("符合条件的折抵额乘购车税率。", "Eligible trade-in deduction multiplied by the purchase tax rate.")];
      }
      case "appliedEquity":
        return [`min(max(0, ${usd(trade.equity)}), ${usd(s.principal + at("start", "loanDown") + trade.appliedEquity - trade.rolledDebt)})`, text("正净值抵减应付车款，最多抵到应付总额。", "Positive trade-in equity reduces the amount due, capped at the purchase balance.")];
      case "rolledDebt":
        return p.tradeInDebt === "roll"
          ? [`max(0, ${usd(trade.payoff)} − ${usd(trade.value)})`, text("折抵后的欠款按所选选项并入本次贷款。", "The shortfall is rolled into the new loan, as selected.")]
          : given("当前选择在提车时补差，并入贷款的金额为 $0。", "The shortfall is settled at pickup. The amount rolled into the loan is $0.");
      case "leasePayment":
        return [`${usd(s.payment)} × ${stage === "start" ? 1 : months - 1}`, text("含按月缴纳税额的月租乘本阶段的期数。首期在签约时支付。", "Monthly payment including monthly tax, multiplied by the payments in this stage. The first payment is due at signing.")];
      case "leaseDown":
      case "acquisition":
      case "leasePrepaidTax": {
        const values = { leaseDown: p.leaseDown, acquisition: p.acquisition, leasePrepaidTax: lease.prepaidTax };
        return [`${usd(values[key])} × ${stage === "start" ? 1 : lease.cycles - 1}`, text("每份租约的对应金额乘本阶段签约次数。", "Per-lease amount multiplied by the number of signings in this stage.")];
      }
      case "mileageCharge": {
        const returns = stage === "end" ? 1 : Math.floor(months / p.leaseTerm) - (s.endsEarly ? 0 : 1);
        return [`max(0, ${number(p.miles)} − ${number(p.leaseMiles)}) × ${p.leaseTerm} ÷ 12 × ${usd(p.overage)} × ${returns}`, text("年超额里程按租期折算，乘每英里费率及本阶段的完整还车次数。", "Annual mileage over the allowance, prorated over the lease term, times the per-mile charge and completed returns in this stage.")];
      }
      case "disposition":
      case "wear": {
        const returns = stage === "end" ? 1 : Math.floor(months / p.leaseTerm) - (s.endsEarly ? 0 : 1);
        return [`${usd(key === "disposition" ? p.disposition : p.leaseWear)} × ${returns}`, text("每次还车的输入金额乘本阶段的完整还车次数。", "Entered amount per return, multiplied by completed returns in this stage.")];
      }
      case "resale":
        return s.method === "lease" ? given("此租赁方案在期末不出售车辆。", "This lease plan does not sell the vehicle at the end.")
          : given("使用你填写的期末预计卖价，作为回款抵减成本。", "The entered resale estimate is credited against costs at the end of the comparison.");
      case "tradeValue":
        return given("直接使用你填写的经销商折抵报价。", "Taken from the dealer trade-in offer you entered.");
      case "tradePayoff":
        return given("直接使用你填写的旧车贷款结清额。", "Taken from the old loan payoff amount you entered.");
      case "initialCosts":
        return given("使用你填写的验车和初期整备费，在提车时计入一次。", "The entered inspection and initial repairs are counted once as cash paid at pickup.");
      case "purchaseFees":
        return given("使用你填写的一次性购车杂费，在提车时计入。", "Taken from the one-time purchase fees you entered and counted at pickup.");
      case "earlyExit":
        return given("使用你填写的提前解约结清额，在最后一份租约中途结束时计入。", "Taken from the early termination payoff you entered for ending the last lease partway through.");
      default:
        return [];
    }
  }

  return { explain };
})();
