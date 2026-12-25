"use strict";

const { defaults, calculate, purchaseQuote } = window.AutoLedger;
const { initialExamples, confirmExamples, transferExamples } = window.StickerAssumptions;
const { isEnglish, t, message: translate, note: translateNote, apply: translatePage } = window.StickerLanguage;
const { attributes: calculationAttributes, attach: attachCalculation, button: calculationButton, close: closeCalculation } = window.StickerCalculationHelp;
const storageKey = "beyond-the-sticker.plans.v2";
const legacyStorageKey = "autoledger.estimate.v1";
const languageKey = "beyond-the-sticker.language";
const themeKey = "beyond-the-sticker.theme";
const byId = (id) => document.getElementById(id);
const form = byId("inputs");
const root = document.documentElement;
const darkPreference = window.matchMedia("(prefers-color-scheme: dark)");
const languageToggle = byId("language-toggle");
const themeToggle = byId("theme-toggle");
let storageStatus = "参数保存在此浏览器";
const invalidFields = { cash: [], finance: [], lease: [], used: [], compare: [] };
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const preciseMoney = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const axisMoney = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });
const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const inputNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 8 });
const amount = (value) => value == null ? "—" : money.format(Math.abs(value) < 0.5 ? 0 : value);
const svg = (drawing) => `<svg viewBox="0 0 24 24" aria-hidden="true">${drawing}</svg>`;
const methods = {
  cash: { title: "全款", english: "Cash", icon: svg('<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 12h.5m11 0h.5"/>') },
  finance: { title: "贷款", english: "Finance", icon: svg('<path d="m3 9 9-5 9 5M4 20h16M7 10v7m5-7v7m5-7v7"/>') },
  lease: { title: "租赁", english: "Lease", icon: svg('<path d="M8 4h8a2 2 0 0 1 2 2v15l-3-2-3 2-3-2-3 2V6a2 2 0 0 1 2-2Zm1 5h6m-6 4h6"/>') },
  used: { title: "二手车" },
};
const parts = {
  vehicle: "车辆折旧 / 租金",
  capital: "利息与机会成本",
  operations: "用车与整备",
  taxes: "税费与注册",
};

const dollar = (key, label, extra = {}) => ({ key, label, unit: "$", min: 0, max: 10000000, ...extra });
const numeric = (key, label, unit, min, max, extra = {}) => ({ key, label, unit, min, max, ...extra });
const select = (key, label, options, extra = {}) => ({ key, label, options, ...extra });
const purchaseDetails = {
  title: "车价与残值", open: true,
  fields: [dollar("price", "购车成交价"), dollar("resale", "期末卖车价")],
};
const loanTerms = { title: "贷款参数", open: true, fields: [
  dollar("down", "贷款现金首付"),
  numeric("loanRate", "合同利率", "%", 0, 100, { hint: "用合同上的 Interest Rate 计算月供。" }),
  numeric("loanTerm", "贷款期", "月", 1, 120, { whole: true }), dollar("loanFees", "贷款手续费"),
  numeric("apr", "APR（参考）", "%", 0, 100, { full: true, optional: true, hint: "APR 可能包含融资费用，供核对报价使用。月供按合同利率计算，贷款手续费另计入本金。" }),
] };
const firstRegistrationField = dollar("firstRegistration", "首年注册费（经销商收取）", {
  full: true, optional: true,
  hint: "单独填写报价中的首年注册费。购车杂费或签约费应扣除这笔金额。留空按年注册费估算，首年免收可填 0。",
});
const registrationPaymentField = select("registrationPayment", "首年注册费支付方式", {
  financed: "计入贷款本金", cash: "提车时现金支付",
}, {
  full: true, when: (get) => get("purchaseMethod")?.value !== "cash" && get("firstRegistration").valueAsNumber > 0,
});
const purchaseCosts = {
  title: "购车税费",
  fields: [
    numeric("purchaseTax", "购车销售税率", "%", 0, 100), dollar("purchaseFees", "一次性购车杂费"),
    dollar("purchaseRebate", "购车优惠", { full: true, hint: "默认以优惠前的成交价为税基。" }),
    firstRegistrationField,
  ],
};
const financePurchaseCosts = { ...purchaseCosts, fields: [...purchaseCosts.fields, registrationPaymentField] };
const quoteCheck = {
  title: "核对经销商落地价", quoteCheck: true,
  note: "输入优惠后、扣除旧车净值和计入贷款费用之前的落地价。计算器总额包含购车税费中单独填写的首年注册费。",
  fields: [
    dollar("dealerTotal", "经销商报价总额", { full: true, optional: true }),
  ],
};
const tradeTaxField = dollar("tradeInTaxDeduction", "可从购车税基扣除的折抵额", {
  full: true, when: (get) => get("tradeInValue").valueAsNumber > 0,
  hint: "没有抵扣就填 0。以报价为准，扣除额最多为折抵价和购车成交价中的较低者。",
});
const tradeDebtField = select("tradeInDebt", "旧车欠款差额怎么付", { cash: "提车时用现金补差", roll: "并入本次贷款" }, {
  full: true, when: (get) => get("purchaseMethod")?.value !== "cash" && get("tradeInPayoff").valueAsNumber > get("tradeInValue").valueAsNumber,
});
function tradeInSettings(extraFields = [], note) {
  return {
    title: "旧车折抵", tradeIn: true, note,
    fields: [
      dollar("tradeInValue", "经销商旧车折抵价"),
      dollar("tradeInPayoff", "旧车贷款结清额", { hint: "旧车已付清则填 0。" }),
      ...extraFields,
    ],
  };
}
const operatingCosts = [
  {
    title: "保险、保养与注册",
    fields: [
      dollar("insurance", "年保险"), dollar("maintenance", "年保养与维修"),
      dollar("registration", "年注册费", { hint: "若已单填首年注册费，这里用于估算每辆车第二年起的续期费用。" }), dollar("ownershipTax", "年车辆持有税"),
      dollar("other", "年其他费用", { full: true, hint: "可填停车、过路费等。" }),
    ],
  },
  {
    title: "燃油与电费",
    fields: [
      select("engine", "能源类型", { gas: "燃油", electric: "纯电" }, { full: true }),
      numeric("mpg", "油耗", "MPG", 0.1, 1000, { when: ["engine", "gas"] }),
      dollar("gasPrice", "油价", { when: ["engine", "gas"], hint: "每加仑" }),
      numeric("kwh", "每百英里耗电", "kWh", 0, 1000, { when: ["engine", "electric"] }),
      dollar("electricPrice", "电价", { when: ["engine", "electric"], hint: "每千瓦时" }),
    ],
  },
];
const groups = {
  cash: [purchaseDetails, tradeInSettings([tradeTaxField]), purchaseCosts, quoteCheck, ...operatingCosts],
  finance: [
    purchaseDetails, loanTerms,
    tradeInSettings([tradeTaxField, tradeDebtField]), financePurchaseCosts, quoteCheck, ...operatingCosts,
  ],
  lease: [
    { title: "租赁参数", open: true, fields: [
      select("leaseMode", "月租输入方式", { quote: "填写经销商报价", estimate: "用残值和 Money Factor 估算" }, { full: true }),
      numeric("leaseTerm", "单次租期", "月", 1, 120, { whole: true }), dollar("leaseDown", "租赁首付"),
      dollar("leasePayment", "未税月租", { full: true, when: ["leaseMode", "quote"], hint: "签约费、首付和税单独填写。首期月租自动计入签约支付。" }),
      dollar("price", "租赁议定车价", { when: ["leaseMode", "estimate"] }),
      dollar("msrp", "厂家建议零售价", { when: ["leaseMode", "estimate"] }),
      numeric("residual", "合约残值率", "%", 0, 100, { when: ["leaseMode", "estimate"] }),
      numeric("moneyFactor", "Money Factor", "", 0, 0.1, { full: true, when: ["leaseMode", "estimate"], hint: "估算用成交价减租赁首付计算调整后资本化成本。" }),
      select("leaseEndAction", "租约到期方式", { return: "还车或按相同条件续租", buyout: "到期买断" }, { full: true }),
    ] },
    { title: "到期买断", open: true, buyoutSummary: true, when: ["leaseEndAction", "buyout"], fields: [
      dollar("buyoutPrice", "合同买断价", { full: true, optional: true, hint: "填未税购买选择权价格。使用残值估算月租时，留空可沿用合同残值。" }),
      dollar("buyoutResale", "比较期末车辆估值", { full: true, optional: true, hint: "填写整个比较期结束时的预计市场价值，即使计划继续持有车辆。" }),
      dollar("buyoutTaxAmount", "买断实际税额", { full: true, optional: true, hint: "已知买断报价税额时直接填写。" }),
      numeric("buyoutTaxRate", "买断销售税率", "%", 0, 100, { when: (get) => !Number.isFinite(get("buyoutTaxAmount").valueAsNumber) }),
      dollar("buyoutFees", "买断及过户费用", { hint: "含购车选择权手续费和适用合同费用。年度续期注册费在日常费用中填写。" }),
      select("buyoutMethod", "买断付款方式", { cash: "全款", finance: "贷款" }, { full: true }),
      dollar("buyoutDown", "买断贷款现金首付", { when: ["buyoutMethod", "finance"] }),
      numeric("buyoutLoanRate", "买断合同利率", "%", 0, 100, { when: ["buyoutMethod", "finance"] }),
      numeric("buyoutLoanTerm", "买断贷款期", "月", 1, 120, { whole: true, when: ["buyoutMethod", "finance"] }),
      dollar("buyoutLoanFees", "买断贷款手续费", { when: ["buyoutMethod", "finance"], hint: "计入买断贷款本金。" }),
      dollar("buyoutInsurance", "买断后年保险", { full: true, optional: true, hint: "留空沿用租赁期间的年保险费用。" }),
      dollar("buyoutMaintenance", "买断后年保养与维修", { full: true, optional: true, hint: "留空沿用租赁期间的年保养维修费用。" }),
    ], note: "买断发生在第一份租约到期时，比较期至少达到租期。买断方案按实际合同填写适用费用。" },
    tradeInSettings([], "旧车只在首份租约签约时结算。租赁首付填合同上的总首付，含用于降低月租的旧车净值。"),
    { title: "租赁税费", fields: [
      dollar("acquisition", "签约费"), dollar("disposition", "退车费", { when: ["leaseEndAction", "return"] }),
      select("leaseTaxTiming", "租赁计税方式", { monthly: "月租按月计税", upfront: "签约时预缴月租税", manual: "填写整份租约税额" }, { full: true }),
      numeric("leaseTax", "租赁销售税率", "%", 0, 100, { full: true, when: ["leaseTaxTiming", ["monthly", "upfront"]], hint: "租赁首付的税在签约时支付。" }),
      dollar("leaseFixedTax", "单份租约总税额", { full: true, when: ["leaseTaxTiming", "manual"], hint: "以报价为准，计入签约支出。" }),
      firstRegistrationField,
    ] },
    { title: "里程限制与还车", when: ["leaseEndAction", "return"], fields: [
      numeric("leaseMiles", "每年包含里程", "mi", 0, 200000, { whole: true }), dollar("overage", "超里程费 / mi"),
      dollar("leaseWear", "退车磨损预估"),
      dollar("exitFee", "提前解约结清额", { full: true, optional: true, hint: "仅用于比较期在租约中途结束的情况。输入 0 表示无结清额。" }),
    ] },
    ...operatingCosts,
  ],
  used: [
    { title: "二手车与付款方式", open: true, fields: [
      select("purchaseMethod", "付款方式", { cash: "全款", finance: "贷款" }, { full: true }),
      ...purchaseDetails.fields,
      dollar("initialCosts", "验车及初期整备", { full: true, hint: "例如购前检测、换轮胎或到手维修。按提车时现金支出计算。" }),
    ] },
    { ...loanTerms, when: ["purchaseMethod", "finance"] },
    tradeInSettings([tradeTaxField, tradeDebtField]), financePurchaseCosts, quoteCheck, ...operatingCosts,
  ],
  compare: [{ fields: [
    numeric("months", "比较期", "月", 1, 120, { whole: true }), numeric("miles", "年行驶里程", "mi", 0, 200000, { whole: true }),
    numeric("capitalRate", "年化资金回报率", "%", 0, 100, { full: true, hint: "用于计算现金支出的机会成本，可填 0%。" }),
  ] }],
};
const defaultPage = "cash";
const usedDefaults = { ...defaults, purchaseMethod: "cash", price: 24000, resale: 14000 };
const fieldsByPage = Object.fromEntries(Object.entries(groups).map(([page, sections]) => [page, sections.flatMap(({ fields }) => fields)]));
const scenarioPages = Object.keys(methods);
const controlFor = (page, key) => byId(`${page}-${key}`);
const isPage = (page) => Object.hasOwn(groups, page);

function fieldMarkup(page, field) {
  const { key, label, unit, full, hint, options, min, max, whole, optional } = field;
  const id = `${page}-${key}`;
  const prefix = unit === "$";
  const description = hint ? ` aria-describedby="hint-${id}"` : "";
  const control = options
    ? `<select id="${id}"${description}>${Object.entries(options).map(([value, text]) => `<option value="${value}" data-i18n>${text}</option>`).join("")}</select>`
    : `<input id="${id}" type="number" inputmode="${whole ? "numeric" : "decimal"}" min="${min}" max="${max}" step="${whole ? 1 : "any"}" ${optional ? 'placeholder="可留空" data-i18n-attr="placeholder"' : "required"}${description}>`;
  const review = key === "loanRate" ? `<div class="rate-review" id="review-${id}" hidden>
      <p class="field-hint" data-i18n>此前保存的 APR 已带入合同利率，请核对合同上的 Interest Rate。</p>
      <button class="secondary-button" type="button" data-confirm-loan-rate data-i18n>确认合同利率</button>
    </div>` : "";
  return `<div class="field${full ? " full" : ""}" id="field-${id}">
    <div class="field-label"><label for="${id}" data-i18n>${label}</label><span class="example-tag" id="example-${id}" data-i18n hidden>示例</span></div>
    <div class="field-control">${prefix ? '<span class="unit prefix" aria-hidden="true">$</span>' : ""}${control}${unit && !prefix ? `<span class="unit" aria-hidden="true" data-i18n>${unit}</span>` : ""}</div>
    ${hint ? `<span class="field-hint" id="hint-${id}" data-i18n>${hint}</span>` : ""}${review}
  </div>`;
}

form.innerHTML = Object.entries(groups).map(([page, sections]) => `<div data-settings-page="${page}" hidden>${sections.map(({ title, open, fields, tradeIn, note, when, quoteCheck, buyoutSummary }, index) => {
  const summary = tradeIn ? `<p class="trade-in-summary" id="${page}-trade-in-summary" role="status" hidden></p>` : "";
  const check = quoteCheck ? `<div class="quote-check" id="${page}-quote-check" role="status"></div>` : "";
  const buyout = buyoutSummary ? '<div class="quote-check" id="lease-buyout-summary" role="status"></div>' : "";
  const description = note ? `<p class="field-hint trade-in-note" data-i18n>${note}</p>` : "";
  const grid = `<div class="field-grid">${quoteCheck || buyoutSummary ? description : ""}${buyout}${fields.map((field) => fieldMarkup(page, field)).join("")}${summary}${check}${quoteCheck || buyoutSummary ? "" : description}</div>`;
  const id = when ? ` id="config-${page}-${index}"` : "";
  return title ? `<details class="config"${id}${open ? " open" : ""}><summary data-i18n>${title}</summary>${grid}</details>` : grid;
}).join("")}</div>`).join("");
const settingsPages = [...form.querySelectorAll("[data-settings-page]")];
const pageLinks = [...document.querySelectorAll(".calculator-nav [data-page]")];
const pageTitle = byId("settings-title");
const resetButton = byId("reset");
const route = byId("sticker-cost-route");
const pageNames = { cash: "全款参数", finance: "贷款方案参数", lease: "租赁方案参数", used: "二手车参数", compare: "共同假设" };

function normalizeInputs(page, saved = {}) {
  const sample = page === "used" ? usedDefaults : defaults;
  const values = { ...saved };
  const hasLoan = page === "finance" || page === "used";
  const legacyRate = hasLoan && !Object.hasOwn(values, "loanRate") &&
    Number.isFinite(values.apr) && values.apr >= 0 && values.apr <= 100;
  if (legacyRate) values.loanRate = values.apr;
  if (!Object.hasOwn(values, "firstRegistration") && Number.isFinite(values.dealerRegistration) && values.dealerRegistration > 0) {
    values.firstRegistration = values.dealerRegistration;
  }
  const normalized = Object.fromEntries(fieldsByPage[page].map(({ key, options, min, max, whole, optional }) => {
    const value = values[key];
    const valid = options ? Object.hasOwn(options, value) : (optional && value === null) ||
      (Number.isFinite(value) && value >= min && value <= max && (!whole || Number.isInteger(value)));
    return [key, valid ? value : sample[key] ?? null];
  }));
  if (hasLoan) normalized.loanRateReview = legacyRate || values.loanRateReview === true;
  normalized.exampleFields = initialExamples(fieldsByPage[page], sample, normalized, values);
  return normalized;
}

function storedInputs() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey));
    if (stored) return stored;
    const legacy = JSON.parse(localStorage.getItem(legacyStorageKey)) ?? {};
    const lease = { ...legacy, insurance: legacy.leaseInsurance ?? legacy.insurance, maintenance: legacy.leaseMaintenance ?? legacy.maintenance };
    return { cash: legacy, finance: legacy, lease, compare: legacy };
  } catch {
    storageStatus = "此浏览器未启用参数保存";
    return {};
  }
}

function setInputs(page, values) {
  for (const { key } of fieldsByPage[page]) {
    if (Object.hasOwn(values, key)) controlFor(page, key).value = values[key] ?? "";
  }
}

const stored = storedInputs();
const plans = Object.fromEntries(Object.keys(groups).map((page) => [page, normalizeInputs(page, stored[page])]));
const copyDialog = byId("vehicle-dialog");
const copySource = byId("copy-source");
const copyOptions = byId("copy-options");
const copyApply = byId("copy-apply");
const copyStatus = byId("copy-status");
const reviewDialog = byId("review-dialog");
let reviewPage = null;
const selectedCopyGroups = () => [...copyOptions.querySelectorAll("input:checked")].map(({ value }) => value);
const hashPage = () => window.location.hash.slice(1);
let activePage = isPage(hashPage()) ? hashPage() : defaultPage;
let result;
let view = "total";
let routeStop = "drive";
const routeSigns = [...document.querySelectorAll("[data-route-stop]")];
const routeMap = byId("route-map");
const { width: routeWidth, height: routeHeight } = routeMap.viewBox.baseVal;
for (const button of routeSigns) {
  const marker = button.parentElement;
  const x = Number(marker.dataset.x);
  const y = Number(marker.dataset.y);
  marker.style.setProperty("--point-x", `${x / routeWidth * 100}%`);
  marker.style.setProperty("--point-y", `${y / routeHeight * 100}%`);
}

const routeLabels = {
  purchase: "购车净价", purchaseTax: "购车销售税", purchaseFees: "购车杂费", loanDown: "贷款首付",
  initialCosts: "验车及初期整备", firstRegistration: "首年注册费",
  tradeInCash: "折抵后的现金调整",
  loanPayment: "已付月供", payoff: "剩余贷款本金", resale: "卖车收入", leaseDown: "租赁首付",
  acquisition: "签约费", leasePrepaidTax: "签约时缴纳的租赁税", leasePayment: "含月缴税月租",
  buyoutPrice: "合同买断价", buyoutTax: "买断税费", buyoutFees: "买断及过户费用",
  buyoutDown: "买断贷款现金首付", buyoutLoanPayment: "已付买断贷款月供",
  disposition: "退车费", mileageCharge: "超里程费", wear: "退车磨损费", earlyExit: "提前解约结清额",
  insurance: "保险", maintenance: "保养与维修", fuel: "燃油或电费", registration: "注册费与持有税", other: "其他用车费用",
};
const routeNames = {
  cash: { start: "提车", drive: "日常用车", end: "卖车" },
  finance: { start: "提车", drive: "月供和用车", end: "卖车结清" },
  lease: { start: "签约提车", drive: "月租和用车", end: "还车" },
};
const routeAmount = (value, useExact = false) => `${value < -0.005 ? "−" : ""}${(useExact ? preciseMoney : money).format(Math.abs(value))}`;
const stopTotal = (items) => Object.values(items).reduce((sum, value) => sum + value, 0);
const itemAmount = (cost) => routeAmount(cost, Math.abs(cost - Math.round(cost)) > 0.001);
const hasTradeIn = (tradeIn) => Boolean(tradeIn?.value || tradeIn?.payoff);
const explained = (item, key, label, display, options) => calculationButton(item, key, t(label), display, options);
const costRow = (item, key, label, value, options) => `<div><dt>${t(label)}</dt><dd>${explained(item, key, label, itemAmount(value), options)}</dd></div>`;

function pendingExamples(page) {
  return fieldsByPage[page].filter(({ key }) => plans[page].exampleFields.includes(key) && !controlFor(page, key).disabled);
}

function exampleCountLabel(count) {
  return count === 1 ? t("1 项示例参数") : translate("{count} 项示例参数", { count });
}

function renderExampleReview() {
  const pending = new Set(pendingExamples(activePage).map(({ key }) => key));
  for (const { key, hint } of fieldsByPage[activePage]) {
    const control = controlFor(activePage, key);
    const tag = byId(`example-${control.id}`);
    tag.hidden = !pending.has(key);
    const description = [...(hint ? [`hint-${control.id}`] : []), ...(pending.has(key) ? [tag.id] : [])].join(" ");
    if (description) control.setAttribute("aria-describedby", description);
    else control.removeAttribute("aria-describedby");
  }
  const status = byId("example-status");
  const label = pending.size ? exampleCountLabel(pending.size) : t("示例参数已核对");
  if (status.textContent !== label) status.textContent = label;
  status.classList.toggle("has-examples", pending.size > 0);
  const button = byId("review-plan");
  button.hidden = !pending.size;
  button.dataset.reviewPage = activePage;
}

function exampleValue(page, field) {
  const value = plans[page][field.key];
  if (field.options) return t(field.options[value]);
  if (field.unit === "$") return itemAmount(value);
  return [inputNumber.format(value), field.unit ? t(field.unit) : ""].filter(Boolean).join(" ");
}

function openExampleReview(page) {
  const pending = pendingExamples(page);
  if (!pending.length) return;
  closeCalculation();
  reviewPage = page;
  byId("review-plan-name").textContent = t(pageNames[page]);
  byId("review-list").innerHTML = pending.map((field) =>
    `<div><dt>${t(field.label)}</dt><dd>${exampleValue(page, field)}</dd></div>`).join("");
  const hasInvalid = invalidFields[page].length > 0;
  byId("review-error").hidden = !hasInvalid;
  byId("review-confirm").disabled = hasInvalid;
  reviewDialog.showModal();
}

function renderMobileSummary(item, title) {
  const summary = byId("mobile-summary");
  summary.hidden = false;
  const displayAmount = (value) => amount(value).length > 10 ? axisMoney.format(value) : amount(value);
  byId("mobile-cost").innerHTML = item.available
    ? `<div><span>${title}</span><strong>${explained(item, "total", "全期真实成本", displayAmount(item.total))}</strong></div>
       <div><span>${t("等效月均")}</span><strong>${explained(item, "monthly", "等效月均", displayAmount(item.monthly))}</strong></div>`
    : `<div class="mobile-unavailable"><span>${title}</span><strong>${t("待补充参数")}</strong></div>`;
  const jump = byId("mobile-jump");
  jump.textContent = t(activePage === "compare" ? "查看对比" : "查看明细");
  jump.setAttribute("aria-controls", activePage === "compare" ? "comparison" : "sticker-cost-route");
}

function copyGroups() {
  const source = plans[copySource.value];
  const target = plans[activePage];
  const bothBuy = !source.leaseMode && !target.leaseMode;
  const canCopyPrice = source.leaseMode !== "quote" && target.leaseMode !== "quote";
  const prices = [
    ...(canCopyPrice ? [["price", "车价"]] : []),
    ...(bothBuy ? [["resale", "期末卖车价"]] : []),
  ];
  const running = ["insurance", "maintenance", "registration", "ownershipTax", "other", "engine",
    ...(source.engine === "gas" ? ["mpg", "gasPrice"] : ["kwh", "electricPrice"])];
  return {
    vehicle: {
      title: "车价与残值", keys: prices.map(([key]) => key),
      detail: prices.map(([key, label]) => `${t(label)} ${itemAmount(source[key])}`).join(" · "),
    },
    running: { title: "日常用车费用", keys: running, detail: t("保险、保养、注册、持有税、其他费用和能源。") },
    trade: {
      title: "旧车折抵", keys: ["tradeInValue", "tradeInPayoff"],
      detail: `${t("经销商旧车折抵价")} ${itemAmount(source.tradeInValue)} · ${t("旧车贷款结清额")} ${itemAmount(source.tradeInPayoff)}`,
    },
  };
}

function renderCopyOptions(selected) {
  copyOptions.innerHTML = Object.entries(copyGroups()).filter(([, { keys }]) => keys.length)
    .map(([key, { title, detail }]) => `<label class="copy-option">
      <input type="checkbox" value="${key}"${selected.includes(key) ? " checked" : ""}>
      <span><strong>${t(title)}</strong><small>${detail}</small></span>
    </label>`).join("");
  copyApply.disabled = !selectedCopyGroups().length;
}

function renderQuoteCheck(item) {
  const check = byId(`${activePage}-quote-check`);
  if (!check) return;
  const { dealerTotal, firstRegistration } = item.inputs;
  const { purchaseTotal } = purchaseQuote(item.inputs);
  const label = "计算器落地价";
  const subtotal = explained(item, "purchaseSubtotal", label, preciseMoney.format(purchaseTotal));
  let comparison = "";
  if (dealerTotal != null) {
    const difference = (Math.round(dealerTotal * 100) - Math.round(purchaseTotal * 100)) / 100;
    const gap = explained(item, "quoteDifference", "报价差额", preciseMoney.format(Math.abs(difference)));
    comparison = (firstRegistration ?? 0) > dealerTotal ? t("首年注册费不能超过经销商报价总额。")
      : difference === 0 ? t("两边金额一致。")
      : translate(difference > 0 ? "经销商报价高 {amount}。请核对优惠、税和杂费。" : "经销商报价低 {amount}。请核对优惠、税和杂费。", { amount: gap });
  }
  check.innerHTML = `<p><span>${t(label)}</span> <strong>${subtotal}</strong></p>${comparison ? `<p>${comparison}</p>` : ""}`;
}

function renderTradeInSummary(item) {
  const { tradeInValue, tradeInPayoff } = plans[activePage];
  const summary = byId(`${activePage}-trade-in-summary`);
  const equity = tradeInValue - tradeInPayoff;
  const shortfall = equity < 0;
  summary.hidden = !tradeInValue && !tradeInPayoff;
  const display = itemAmount(Math.abs(equity));
  summary.innerHTML = translate(shortfall ? "旧车欠款差额 {amount}" : "旧车净值 {amount}", {
    amount: item.available ? explained(item, shortfall ? "tradeShortfall" : "tradeEquity", shortfall ? "旧车欠款差额" : "旧车净值", display) : display,
  });
}

function calculatePlan(page) {
  const method = plans[page].purchaseMethod ?? page;
  const inputs = { ...defaults, ...plans.compare, ...plans[page] };
  const { scenarios, months, distance } = calculate(inputs);
  const scenario = scenarios.find(({ key }) => key === method);
  return { ...scenario, key: page, method, months, distance, inputs };
}

function renderLoanRateReview() {
  const review = byId(`review-${activePage}-loanRate`);
  if (!review) return;
  review.hidden = !plans[activePage].loanRateReview;
  review.querySelector("button").disabled = !controlFor(activePage, "loanRate").validity.valid;
}

function renderBuyoutSummary(item) {
  if (item.method !== "lease" || item.inputs.leaseEndAction !== "buyout") return;
  const summary = byId("lease-buyout-summary");
  if (!item.available) {
    summary.textContent = translateNote(item.notes[0]);
    return;
  }
  const buyout = item.buyoutCalculation;
  const cash = explained(item, "buyoutCash", "买断时现金", preciseMoney.format(buyout.cashDue));
  const payment = buyout.payment === null ? "" :
    `<p>${t("买断贷款月供")} <strong>${explained(item, "buyoutPayment", "买断贷款月供", preciseMoney.format(buyout.payment))}</strong></p>`;
  summary.innerHTML = `<p>${translate("第 {month} 月买断", { month: buyout.month })}</p>
    <p>${t("买断总额")} <strong>${explained(item, "buyoutTotal", "买断总额", preciseMoney.format(buyout.total))}</strong></p>
    <p>${t("买断时现金")} <strong>${cash}</strong></p>${payment}`;
}

function renderRoute() {
  closeCalculation();
  const item = calculatePlan(activePage);
  renderMobileSummary(item, t("全期成本"));
  renderTradeInSummary(item);
  renderQuoteCheck(item);
  renderLoanRateReview();
  renderBuyoutSummary(item);
  const { months, distance, method } = item;
  byId("route-scope").innerHTML = `${translate("{count} 个月", { count: months })} · ${explained(item, "distance", "预计总里程", translate("{count} 英里", { count: number.format(distance) }))}`;
  byId("hero-title").textContent = t(activePage === "lease" && item.inputs.leaseEndAction === "buyout"
    ? "租赁及买断成本"
    : { cash: "全款成本", finance: "贷款成本", lease: "租赁成本", used: "二手车成本" }[activePage]);
  route.classList.toggle("is-unavailable", !item.available);
  if (!item.available) {
    byId("route-total").innerHTML = `<p class="route-warning">${translateNote(item.notes[0])}</p>`;
    return;
  }
  const names = { ...routeNames[method] };
  const buyout = item.buyoutCalculation;
  if (buyout) {
    if (buyout.month < months) names.drive = "租赁与买断";
    names.end = buyout.month === months ? "买断及期末估值" : buyout.method === "finance" ? "卖车结清" : "卖车";
  }
  if (item.endsEarly) names.end = "提前解约";
  for (const sign of routeSigns) {
    const key = sign.dataset.routeStop;
    const value = stopTotal(item.timeline[key]);
    sign.setAttribute("aria-pressed", String(key === routeStop));
    sign.parentElement.classList.toggle("is-active", key === routeStop);
    sign.setAttribute("aria-label", `${t(names[key])}${isEnglish() ? ", " : "，"}${t(value < -0.005 ? "净回收" : "净支出")} ${routeAmount(Math.abs(value))}`);
    attachCalculation(sign, item, "stage", t(names[key]), itemAmount(value), { stage: key, labels: routeLabels });
    sign.innerHTML = `<span>${t(names[key])}</span><strong>${routeAmount(value)}</strong>`;
  }
  routeMap.dataset.stop = routeStop;
  byId("route-total").innerHTML = `<span>${t("全期真实成本")}</span><b>${explained(item, "total", "全期真实成本", routeAmount(item.total))}</b><small>${t("等效月均")} ${explained(item, "monthly", "等效月均", routeAmount(item.monthly))}</small>`;
  const detail = item.timeline[routeStop];
  const period = { start: t("第 0 月"), drive: translate("第 1–{count} 月", { count: months }), end: t("比较期末") }[routeStop];
  const costs = Object.entries(detail).map(([key, value]) => {
    const label = key === "leasePayment" && routeStop === "start" ? "首期含税月租" : routeLabels[key];
    return costRow(item, key, label, value, { stage: routeStop });
  }).join("");
  const resaleNote = routeStop === "end" && method !== "lease" ? `<p class="route-cost-note">${translate("买入到卖出的车辆净成本为 {amount}。", { amount: explained(item, "vehicle", "车辆净成本 / 租金", routeAmount(item.breakdown.vehicle)) })}</p>` : "";
  let buyoutNote = "";
  if (buyout && routeStop === (buyout.month === months ? "end" : "drive")) {
    const details = translate("第 {month} 月买断，届时支付现金 {amount}。", {
      month: buyout.month, amount: explained(item, "buyoutCash", "买断时现金", itemAmount(buyout.cashDue)),
    });
    const financing = buyout.payment === null ? "" : `<p class="route-cost-note">${translate("买断贷款本金 {principal}，月供 {payment}。", {
      principal: explained(item, "buyoutPrincipal", "买断贷款本金", itemAmount(buyout.principal)),
      payment: explained(item, "buyoutPayment", "买断贷款月供", itemAmount(buyout.payment)),
    })}</p>`;
    buyoutNote = `<p class="route-cost-note">${details}</p>${financing}`;
  }
  const financedRegistration = item.registrationCalculation.financed;
  const registrationNote = routeStop === "start" && financedRegistration > 0
    ? `<p class="route-cost-note">${translate("首年注册费 {amount} 已计入贷款本金。", { amount: explained(item, "financedRegistration", "首年注册费计入贷款本金", itemAmount(financedRegistration)) })}</p>`
    : "";
  const trade = item.tradeIn;
  let tradeDetails = "";
  if (routeStop === "start" && hasTradeIn(trade)) {
    const rows = [
      ["tradeValue", "经销商旧车折抵价", trade.value], ["tradePayoff", "旧车贷款结清额", trade.payoff], ["tradeEquity", "旧车净值", trade.equity],
      ["taxSavings", "购车销售税节省", trade.taxSavings], ["appliedEquity", "用于减少新贷款的折抵净值", trade.appliedEquity], ["rolledDebt", "并入新贷款的旧车欠款", trade.rolledDebt],
    ].filter(([, , value], index) => index < 3 || value > 0);
    if (method === "finance") rows.push(["principal", "本次贷款本金", item.principal]);
    tradeDetails = `<h4 class="route-trade-title">${t("旧车折抵")}</h4><dl class="route-costs">${rows.map(([key, label, value]) => costRow(item, key, label, value)).join("")}</dl>`;
  }
  const notes = item.notes.map((note) => `<p class="route-cost-note">${translateNote(note)}</p>`).join("");
  const phaseTotal = explained(item, "stage", names[routeStop], itemAmount(stopTotal(detail)), { stage: routeStop, labels: routeLabels });
  byId("route-cost-details").innerHTML = `<div class="route-detail-head"><h3>${translate("{stop}费用明细", { stop: t(names[routeStop]) })}</h3><span>${period} · ${phaseTotal}</span></div>${costs ? `<dl class="route-costs">${costs}</dl>` : `<p class="route-cost-note">${t("这一阶段没有现金支出。")}</p>`}${tradeDetails}${registrationNote}${buyoutNote}${resaleNote}${notes}`;
  const opportunity = item.breakdown.opportunity;
  const tradeAccount = hasTradeIn(trade) ? costRow(item, "cashOutlay", "名义现金净支出", item.cashOutlay) + costRow(item, "tradeEquity", "旧车净值调整", trade.equity) : "";
  const nominalLabel = hasTradeIn(trade) ? "名义总成本" : "名义净支出";
  const nominal = explained(item, "nominal", nominalLabel, routeAmount(item.nominal, true));
  const opportunityValue = explained(item, "opportunity", "资金机会成本", `${opportunity > 0.005 ? "+" : ""}${routeAmount(opportunity, true)}`);
  byId("route-account").innerHTML = `${tradeAccount}<div><dt>${t(nominalLabel)}</dt><dd>${nominal}</dd></div><div><dt>${t("资金机会成本")}</dt><dd>${opportunityValue}</dd></div>`;
}

function renderValidation() {
  const error = byId("invalid");
  const fields = invalidFields[activePage].map(({ label, min, max }) => `${t(label)}${isEnglish() ? ` (${min}–${max})` : `（${min}–${max}）`}`).join(isEnglish() ? ", " : "、");
  error.hidden = !fields;
  error.textContent = fields ? translate("请检查{fields}。暂用这些字段上次的有效值。", { fields }) : "";
}

function updateFieldVisibility(page) {
  const get = (key) => controlFor(page, key);
  const isVisible = (when) => !when || (typeof when === "function" ? when(get) : [when[1]].flat().includes(get(when[0]).value));
  groups[page].forEach((section, index) => {
    const sectionVisible = isVisible(section.when);
    if (section.when) byId(`config-${page}-${index}`).hidden = !sectionVisible;
    for (const { key, when } of section.fields) {
      const visible = isVisible(when);
      const control = get(key);
      byId(`field-${control.id}`).hidden = !visible;
      control.disabled = !sectionVisible || !visible;
    }
  });
}

function savePlans() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(plans));
    storageStatus = "参数保存在此浏览器";
  } catch {
    storageStatus = "参数仅在当前页面有效";
  }
  byId("storage-status").textContent = t(storageStatus);
}

function readAndUpdate(event) {
  updateFieldVisibility(activePage);
  const errors = [];
  for (const field of fieldsByPage[activePage]) {
    const { key, options } = field;
    const control = controlFor(activePage, key);
    control.removeAttribute("aria-invalid");
    if (control.disabled) continue;
    if (!control.validity.valid) {
      errors.push(field);
      control.setAttribute("aria-invalid", "true");
    } else {
      plans[activePage][key] = options ? control.value : control.value === "" ? null : control.valueAsNumber;
      if (event?.target === control) {
        plans[activePage].exampleFields = confirmExamples(plans[activePage].exampleFields, [key]);
        if (key === "loanRate") plans[activePage].loanRateReview = false;
      }
    }
  }
  invalidFields[activePage] = errors;
  savePlans();
  renderValidation();
  renderEstimate();
}

function renderEstimate() {
  renderExampleReview();
  if (activePage !== "compare") {
    renderRoute();
    return;
  }
  const scenarios = scenarioPages.map(calculatePlan);
  const { months, distance } = scenarios[0];
  result = { scenarios, months, distance };
  renderResults();
}

function renderPage() {
  const compare = activePage === "compare";
  for (const panel of settingsPages) panel.hidden = panel.dataset.settingsPage !== activePage;
  for (const link of pageLinks) {
    if (link.dataset.page === activePage) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  pageTitle.textContent = t(pageNames[activePage]);
  resetButton.setAttribute("aria-label", t(compare ? "重置共同假设" : "重置当前方案"));
  byId("common-note").hidden = !compare;
  byId("vehicle-actions").hidden = compare;
  byId("shared-settings-link").hidden = compare;
  byId("comparison").hidden = !compare;
  route.hidden = compare;
  renderValidation();
  renderEstimate();
}

function showPage(page) {
  if (activePage === page) return;
  if (copyDialog.open) copyDialog.close();
  if (reviewDialog.open) reviewDialog.close();
  copyStatus.textContent = "";
  activePage = page;
  routeStop = "drive";
  renderPage();
}

function renderResults() {
  closeCalculation();
  const { scenarios, months, distance } = result;
  const sorted = scenarios.filter(({ available }) => available).sort((a, b) => a.total - b.total);
  const best = sorted[0];
  const next = sorted[1];
  const isTie = Math.abs(best.total - next.total) < 0.5;
  const includesSamples = pendingExamples("compare").length > 0 || scenarios.some((scenario) => scenario.available && pendingExamples(scenario.key).length);
  const needsRateReview = scenarios.some((scenario) => scenario.method === "finance" && scenario.inputs.loanRateReview);
  const provisional = includesSamples || needsRateReview || invalidFields.compare.length > 0 || sorted.some(({ key }) => invalidFields[key].length);
  renderMobileSummary(best, isTie ? t("最低估算") : translate("最低估算 · {plan}", { plan: t(methods[best.key].title) }));
  byId("scope").innerHTML = `${translate("{count} 个月", { count: months })} · ${explained(best, "distance", "预计总里程", `${number.format(distance)} mi`)} · USD`;
  byId("scenarios").innerHTML = scenarios.map((scenario) => {
    const { key, available, total, upfront, payment, notes } = scenario;
    const { title, english } = methods[key];
    const { icon } = methods[scenario.method];
    const paymentType = key === "used" ? t(methods[scenario.method].title)
      : key === "lease" && scenario.inputs.leaseEndAction === "buyout" ? t("到期买断")
      : isEnglish() ? "" : english;
    const paymentLabel = scenario.method === "lease" ? "实际月租" : "实际月供";
    const buyout = scenario.buyoutCalculation;
    const buyoutMetrics = buyout ? `<div><dt>${translate("第 {month} 月买断现金", { month: buyout.month })}</dt><dd>${explained(scenario, "buyoutCash", "买断时现金", preciseMoney.format(buyout.cashDue))}</dd></div>
      ${buyout.payment === null ? "" : `<div><dt>${t("买断贷款月供")}</dt><dd>${explained(scenario, "buyoutPayment", "买断贷款月供", preciseMoney.format(buyout.payment))}</dd></div>`}` : "";
    const sampleCount = pendingExamples(key).length;
    const winner = !isTie && best.key === key;
    return `<article class="scenario ${key}${winner ? " best" : ""}">
      <div class="scenario-heading"><span class="scenario-icon">${icon}</span><div class="scenario-name"><h3>${t(title)}</h3>${paymentType ? `<span class="scenario-code">${paymentType}</span>` : ""}</div></div>
      ${available
        ? `<dl class="scenario-metrics">
             <div class="main-figure"><dt>${t("全期成本")}</dt><dd>${explained(scenario, "total", "全期真实成本", amount(total))}</dd></div>
             <div><dt>${t("提车净现金")}</dt><dd>${explained(scenario, "upfront", "提车净现金", preciseMoney.format(upfront), { labels: routeLabels })}</dd></div>
             <div><dt>${t(paymentLabel)}</dt><dd>${payment === null ? t("无") : explained(scenario, "payment", paymentLabel, preciseMoney.format(payment))}</dd></div>
             ${buyoutMetrics}
           </dl>`
        : `<p class="unavailable">${translateNote(notes[0])}</p>`}
      <div class="scenario-sample">${sampleCount ? `<button class="example-review-button" type="button" data-review-page="${key}" aria-haspopup="dialog">${exampleCountLabel(sampleCount)} · ${t("核对")}</button>` : t("示例参数已核对")}</div>
      ${scenario.method === "finance" && scenario.inputs.loanRateReview ? `<p class="scenario-status">${t("待核对合同利率")}</p>` : ""}
      ${invalidFields[key].length ? `<p class="scenario-status">${t("部分字段暂用上次的有效值。")}</p>` : ""}
      <div class="scenario-footer">
        <a class="scenario-edit" href="#${key}" data-page="${key}" data-analytics-tab="calculator">${translate("编辑{plan}参数", { plan: t(title) })}</a>
        ${winner ? `<span class="winner-label">${t(provisional ? "估算最低" : "成本最低")}</span>` : ""}
      </div>
    </article>`;
  }).join("");
  const checked = svg('<path d="M20 6 9 17l-5-5"/>');
  const qualifier = sorted.length < scenarios.length ? t("在可比较的方案中，") : "";
  const comparison = {
    best: `<strong>${t(methods[best.key].title)}</strong>`, next: `<strong>${t(methods[next.key].title)}</strong>`,
    difference: `<strong>${explained(best, "difference", "相差金额", amount(next.total - best.total), { reference: next })}</strong>`,
  };
  byId("insight").innerHTML = `${checked}<div><p>${qualifier}${isTie
    ? translate("{best}与{next}的全期成本最低，差额不足 $0.50。", comparison)
    : translate("按当前参数，{best}的全期成本最低，比{next}少 {difference}。", comparison)}</p>
    ${includesSamples ? `<p class="comparison-sample-note">${t("当前排名包含尚未核对的示例参数。点击各方案或共同假设的核对按钮可查看具体数值。")}</p>` : ""}
    ${needsRateReview ? `<p class="comparison-sample-note">${t("旧版保存的贷款利率暂用于估算。请核对合同利率后再确认排名。")}</p>` : ""}</div>`;
  renderChart();
  renderTable();
}

function renderChart() {
  if (!result) return;
  closeCalculation();
  const { scenarios, months } = result;
  const divisor = view === "monthly" ? months : 1;
  const positiveParts = (scenario) => Object.values(scenario.chart).reduce((total, value) => total + Math.max(0, value), 0);
  const values = scenarios.filter(({ available }) => available);
  const max = Math.max(1, ...values.map((scenario) => positiveParts(scenario) / divisor));
  const increment = 10 ** Math.floor(Math.log10(max));
  const top = Math.ceil(max / (increment / 2)) * (increment / 2);
  const containsCredit = values.some(({ chart }) => Object.values(chart).some((value) => value < -0.005));
  byId("legend").innerHTML = Object.entries(parts).map(([key, label]) => `<li><span class="swatch part-${key}"></span>${t(label)}</li>`).join("");
  byId("chart").innerHTML = scenarios.map((scenario) => {
    const segments = Object.entries(scenario.chart ?? {}).filter(([, value]) => value > 0).map(([key, value]) => {
      const label = t(parts[key]);
      const display = amount(value / divisor);
      const help = calculationAttributes(scenario, key, label, display, { averaged: view === "monthly" });
      return `<button type="button" class="bar-segment part-${key}" style="width:${value / divisor / top * 100}%" aria-label="${label} ${display}" aria-controls="calculation-help" aria-expanded="false" ${help}></button>`;
    }).join("");
    const description = scenario.available ? Object.entries(scenario.chart).map(([key, value]) => `${t(parts[key])} ${amount(value / divisor)}`).join(isEnglish() ? ", " : "，") : t("待补充参数");
    const value = scenario.available ? explained(scenario, view, view === "monthly" ? "等效月均" : "全期真实成本", amount(scenario.total / divisor)) : "—";
    return `<div class="chart-row"><span class="chart-label">${t(methods[scenario.key].title)}</span><div class="bar" role="group" aria-label="${description}">${segments}</div><span class="chart-value">${value}</span></div>`;
  }).join("") + `<div class="chart-axis" aria-hidden="true"><span>$0</span><span>${axisMoney.format(top / 2)}</span><span>${axisMoney.format(top)}</span></div>`;
  const note = byId("chart-note");
  note.hidden = !containsCredit;
  note.textContent = containsCredit ? t("条形显示正向费用，右侧净成本已扣除负项。负项金额见费用明细。") : "";
}

function renderTable() {
  const { scenarios } = result;
  const includesTrade = scenarios.some(({ tradeIn }) => hasTradeIn(tradeIn));
  const tradeCosts = includesTrade ? [
    ["cashOutlay", "名义现金净支出", (s) => s.cashOutlay, "group-start"],
    ["tradeEquity", "旧车净值调整", (s) => s.tradeIn.equity],
  ] : [];
  const tradeDetails = includesTrade ? [
    ["tradeValue", "经销商旧车折抵价", (s) => s.tradeIn.value, "group-start"],
    ["tradePayoff", "旧车贷款结清额", (s) => s.tradeIn.payoff],
    ["taxSavings", "购车销售税节省", (s) => s.tradeIn.taxSavings],
    ["rolledDebt", "并入新贷款的旧车欠款", (s) => s.tradeIn.rolledDebt],
    ["principal", "本次贷款本金", (s) => s.principal],
  ] : [];
  const buyoutDetails = scenarios.some((scenario) => scenario.buyoutCalculation) ? [
    ["buyoutPrice", "合同买断价", (s) => s.buyoutCalculation?.price, "group-start"],
    ["buyoutTax", "买断税费", (s) => s.buyoutCalculation?.tax],
    ["buyoutFees", "买断及过户费用", (s) => s.buyoutCalculation?.fees],
    ["buyoutLoanFees", "买断贷款手续费", (s) => s.buyoutCalculation?.method === "finance" ? s.buyoutCalculation.loanFees : null],
    ["buyoutCash", "买断时现金", (s) => s.buyoutCalculation?.cashDue],
    ["buyoutPrincipal", "买断贷款本金", (s) => s.buyoutCalculation?.method === "finance" ? s.buyoutCalculation.principal : null],
    ["buyoutPayment", "买断贷款月供", (s) => s.buyoutCalculation?.payment],
  ] : [];
  const detailRows = [
    ["vehicle", "车辆净成本 / 租金", (s) => s.breakdown.vehicle],
    ["interest", "贷款利息 / 租赁融资费", (s) => s.breakdown.interest],
    ["tax", "销售税", (s) => s.breakdown.tax],
    ["fees", "购车、贷款或租约杂费", (s) => s.breakdown.fees],
    ["initialCosts", "验车及初期整备", (s) => s.key === "used" ? s.breakdown.initialCosts : null],
    ["insurance", "保险", (s) => s.breakdown.insurance],
    ["maintenance", "保养与维修", (s) => s.breakdown.maintenance],
    ["fuel", "燃油或电费", (s) => s.breakdown.fuel],
    ["registration", "注册费与持有税", (s) => s.breakdown.registration],
    ["other", "其他用车费用", (s) => s.breakdown.other],
    ...tradeCosts,
    ["nominal", includesTrade ? "名义总成本" : "名义净支出", (s) => s.nominal, "group-start"],
    ["opportunity", "资金机会成本", (s) => s.breakdown.opportunity],
    ["total", "真实总成本（期末值）", (s) => s.total, "key-row"],
    ["monthly", "等效月均", (s) => s.monthly],
    ["perMile", "每英里成本", (s) => s.perMile],
    ["upfront", includesTrade ? "提车现金净支出" : "提车时支付", (s) => s.upfront, "group-start"],
    ["payment", "合约月供 / 含月缴税月租", (s) => s.payment],
    ["resale", "期末卖车收入", (s) => s.endValue],
    ["payoff", "期末剩余贷款本金", (s) => s.balance],
    ...buyoutDetails,
    ...tradeDetails,
  ];
  const table = byId("details");
  table.innerHTML = `<thead><tr><th scope="col">${t("费用项")}</th>${scenarios.map(({ key }) => `<th scope="col">${t(methods[key].title)}</th>`).join("")}</tr></thead>
  <tbody>${detailRows.map(([key, label, get, style]) => `<tr${style ? ` class="${style}"` : ""}><th scope="row">${t(label)}</th>${scenarios.map((scenario) => {
    if (!scenario.available) return "<td>—</td>";
    const value = get(scenario);
    if (value == null && !(key === "interest" && scenario.method === "lease")) return "<td>—</td>";
    const title = `${t(methods[scenario.key].title)} · ${t(label)}`;
    return `<td>${calculationButton(scenario, key, title, key === "perMile" ? preciseMoney.format(value) : amount(value), key === "upfront" ? { labels: routeLabels } : undefined)}</td>`;
  }).join("")}</tr>`).join("")}</tbody>`;
  table.parentElement.nextElementSibling?.remove();
  const notes = scenarios.flatMap(({ key, notes }) => notes.map((item) => `${t(methods[key].title)} · ${translateNote(item)}`));
  if (notes.length) {
    const paragraph = document.createElement("p");
    paragraph.className = "table-note";
    paragraph.textContent = notes.join(" ");
    table.parentElement.after(paragraph);
  }
}

function savePreference(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // The selection stays active for the current page.
  }
}

function renderTheme() {
  const dark = root.dataset.theme ? root.dataset.theme === "dark" : darkPreference.matches;
  themeToggle.setAttribute("aria-pressed", String(dark));
  themeToggle.setAttribute("aria-label", t("深色模式"));
  themeToggle.title = t(dark ? "切换到浅色模式" : "切换到深色模式");
  themeToggle.querySelector(".mode-sun").hidden = !dark;
  themeToggle.querySelector(".mode-moon").hidden = dark;
  byId("theme-color").content = dark ? "#101c1e" : "#f3f7f4";
}

function renderLanguage() {
  translatePage();
  const label = isEnglish() ? "Switch to Chinese" : "切换到英文";
  languageToggle.setAttribute("aria-label", label);
  languageToggle.title = label;
  const name = languageToggle.firstElementChild;
  name.lang = isEnglish() ? "zh-CN" : "en";
  name.textContent = isEnglish() ? "中文" : "EN";
  byId("storage-status").textContent = t(storageStatus);
  renderTheme();
  renderPage();
}

languageToggle.addEventListener("click", () => {
  root.lang = isEnglish() ? "zh-CN" : "en";
  copyStatus.textContent = "";
  savePreference(languageKey, root.lang);
  renderLanguage();
});
themeToggle.addEventListener("click", () => {
  root.dataset.theme = themeToggle.getAttribute("aria-pressed") === "true" ? "light" : "dark";
  savePreference(themeKey, root.dataset.theme);
  renderTheme();
});
darkPreference.addEventListener("change", renderTheme);

form.addEventListener("submit", (event) => event.preventDefault());
form.addEventListener("input", readAndUpdate);
form.addEventListener("click", (event) => {
  if (!event.target.closest("[data-confirm-loan-rate]")) return;
  if (!controlFor(activePage, "loanRate").validity.valid) return;
  plans[activePage].loanRateReview = false;
  plans[activePage].exampleFields = confirmExamples(plans[activePage].exampleFields, ["loanRate"]);
  readAndUpdate();
});
byId("copy-vehicle").addEventListener("click", () => {
  closeCalculation();
  copyStatus.textContent = "";
  byId("copy-destination").textContent = translate("所选资料将覆盖{plan}中的对应字段。各方案保留原有的优惠、利率、税率、杂费和租赁条件。", { plan: t(methods[activePage].title) });
  copySource.innerHTML = scenarioPages.filter((page) => page !== activePage)
    .map((page) => `<option value="${page}">${t(methods[page].title)}</option>`).join("");
  renderCopyOptions(["running"]);
  copyDialog.showModal();
});
copySource.addEventListener("change", () => renderCopyOptions(selectedCopyGroups()));
copyOptions.addEventListener("change", () => { copyApply.disabled = !selectedCopyGroups().length; });
byId("copy-cancel").addEventListener("click", () => copyDialog.close());
byId("copy-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const selected = selectedCopyGroups();
  if (!selected.length) return;
  const groups = copyGroups();
  const source = plans[copySource.value];
  const patch = Object.fromEntries(selected.flatMap((key) => groups[key].keys).map((key) => [key, source[key]]));
  setInputs(activePage, patch);
  plans[activePage].exampleFields = transferExamples(plans[activePage].exampleFields, source.exampleFields, Object.keys(patch));
  // Keep copied values when a control is hidden or disabled.
  Object.assign(plans[activePage], patch);
  copyDialog.close();
  readAndUpdate();
  copyStatus.textContent = translate("已从{plan}复制所选资料。", { plan: t(methods[copySource.value].title) });
});
document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-review-page]");
  if (button) openExampleReview(button.dataset.reviewPage);
});
byId("review-cancel").addEventListener("click", () => reviewDialog.close());
byId("review-edit").addEventListener("click", () => {
  const page = reviewPage;
  const fields = pendingExamples(page);
  const firstField = invalidFields[page][0] ?? fields[0];
  reviewDialog.close();
  if (activePage !== page) {
    history.pushState(null, "", `#${page}`);
    showPage(page);
  }
  for (const { key } of [...fields, ...invalidFields[page]]) {
    const section = controlFor(page, key).closest("details");
    if (section) section.open = true;
  }
  const control = controlFor(page, firstField.key);
  control.focus({ preventScroll: true });
  control.scrollIntoView({ block: "center" });
});
byId("review-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const page = reviewPage;
  if (invalidFields[page].length) return;
  plans[page].exampleFields = confirmExamples(plans[page].exampleFields, pendingExamples(page).map(({ key }) => key));
  reviewDialog.close();
  savePlans();
  renderEstimate();
  if (activePage === "compare" && page !== "compare") {
    byId("scenarios").querySelector(`a[data-page="${page}"]`).focus({ preventScroll: true });
  } else pageTitle.focus({ preventScroll: true });
});
byId("mobile-jump").addEventListener("click", () => {
  const heading = byId(activePage === "compare" ? "results-title" : "hero-title");
  heading.focus({ preventScroll: true });
  byId(activePage === "compare" ? "comparison" : "sticker-cost-route").scrollIntoView({ block: "start" });
});
resetButton.addEventListener("click", () => {
  copyStatus.textContent = "";
  plans[activePage] = normalizeInputs(activePage);
  setInputs(activePage, plans[activePage]);
  routeStop = "drive";
  readAndUpdate();
});
document.addEventListener("click", (event) => {
  const link = event.target.closest("a[data-page]");
  if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (window.location.hash !== link.hash) history.pushState(null, "", link.hash);
  showPage(link.dataset.page);
  if (!pageLinks.includes(link)) pageTitle.focus({ preventScroll: true });
  pageLinks[0].parentElement.scrollIntoView();
});
window.addEventListener("hashchange", () => {
  const target = hashPage();
  if (target === "method") byId("method").open = true;
  const page = target === "" || target === "calculator" ? defaultPage : target;
  if (!isPage(page) || activePage === page) return;
  showPage(page);
  pageLinks[0].parentElement.scrollIntoView();
});
for (const sign of routeSigns) sign.addEventListener("click", () => {
  routeStop = sign.dataset.routeStop;
  renderRoute();
});
document.querySelectorAll("[data-view]").forEach((button, _, buttons) => button.addEventListener("click", () => {
  view = button.dataset.view;
  buttons.forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
  renderChart();
}));
document.querySelector(".help-link").addEventListener("click", () => { byId("method").open = true; });
if (window.location.hash === "#method") byId("method").open = true;
try {
  if (localStorage.getItem(languageKey) === "zh-CN") root.lang = "zh-CN";
} catch {}
for (const [page, values] of Object.entries(plans)) {
  setInputs(page, values);
  updateFieldVisibility(page);
}
renderLanguage();
