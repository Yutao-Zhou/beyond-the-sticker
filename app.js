"use strict";

const { defaults, calculate } = window.AutoLedger;
const storageKey = "autoledger.estimate.v1";
const byId = (id) => document.getElementById(id);
const form = byId("inputs");
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const preciseMoney = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const amount = (value) => value == null ? "—" : money.format(Math.abs(value) < 0.5 ? 0 : value);
const svg = (drawing) => `<svg viewBox="0 0 24 24" aria-hidden="true">${drawing}</svg>`;
const methods = {
  cash: { title: "全款", english: "Cash", icon: svg('<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 12h.5m11 0h.5"/>') },
  finance: { title: "贷款", english: "Finance", icon: svg('<path d="m3 9 9-5 9 5M4 20h16M7 10v7m5-7v7m5-7v7"/>') },
  lease: { title: "租赁", english: "Lease", icon: svg('<path d="M8 4h8a2 2 0 0 1 2 2v15l-3-2-3 2-3-2-3 2V6a2 2 0 0 1 2-2Zm1 5h6m-6 4h6"/>') },
};
const parts = {
  vehicle: "车辆折旧 / 租金",
  capital: "利息与机会成本",
  operations: "日常用车",
  taxes: "税费与注册",
};

const dollar = (key, label, extra = {}) => ({ key, label, unit: "$", min: 0, max: 10000000, ...extra });
const numeric = (key, label, unit, min, max, extra = {}) => ({ key, label, unit, min, max, ...extra });
const select = (key, label, options, extra = {}) => ({ key, label, options, ...extra });
const groups = [
  {
    title: "车辆与使用", open: true,
    fields: [
      dollar("price", "购车成交价"), dollar("resale", "期末卖车价"),
      numeric("months", "比较期", "月", 1, 120, { whole: true }), numeric("miles", "年行驶里程", "mi", 0, 200000, { whole: true }),
      numeric("capitalRate", "年化资金回报率", "%", 0, 100, { full: true, hint: "用于计算现金支出的机会成本，可填 0%。" }),
    ],
  },
  {
    title: "购车税费", english: "Cash & Finance",
    fields: [
      numeric("purchaseTax", "购车销售税率", "%", 0, 100), dollar("purchaseFees", "一次性购车杂费"),
      dollar("purchaseRebate", "购车优惠", { full: true, hint: "适用于全款和贷款。默认以优惠前的成交价为税基。" }),
    ],
  },
  {
    title: "贷款参数", english: "Finance",
    fields: [
      dollar("down", "贷款首付"), numeric("apr", "贷款利率 APR", "%", 0, 100),
      numeric("loanTerm", "贷款期", "月", 1, 120, { whole: true }), dollar("loanFees", "贷款手续费"),
    ],
  },
  {
    title: "租赁参数", english: "Lease",
    fields: [
      select("leaseMode", "月租输入方式", { quote: "填写经销商报价", estimate: "用残值和 Money Factor 估算" }, { full: true }),
      numeric("leaseTerm", "单次租期", "月", 1, 120, { whole: true }), dollar("leaseDown", "租赁首付"),
      dollar("leasePayment", "未税月租", { full: true, when: ["leaseMode", "quote"], hint: "签约费、首付和税单独填写。首期月租自动计入签约支付。" }),
      dollar("msrp", "厂家建议零售价", { when: ["leaseMode", "estimate"] }),
      numeric("residual", "合约残值率", "%", 0, 100, { when: ["leaseMode", "estimate"] }),
      numeric("moneyFactor", "Money Factor", "", 0, 0.1, { full: true, when: ["leaseMode", "estimate"], hint: "估算用成交价减租赁首付计算调整后资本化成本。" }),
      dollar("acquisition", "签约费"), dollar("disposition", "退车费"),
      select("leaseTaxTiming", "租赁计税方式", { monthly: "月租按月计税", upfront: "签约时预缴月租税", manual: "填写整份租约税额" }, { full: true }),
      numeric("leaseTax", "租赁销售税率", "%", 0, 100, { full: true, when: ["leaseTaxTiming", ["monthly", "upfront"]], hint: "租赁首付的税在签约时支付。" }),
      dollar("leaseFixedTax", "单份租约总税额", { full: true, when: ["leaseTaxTiming", "manual"], hint: "以报价为准，计入签约支出。" }),
      numeric("leaseMiles", "每年包含里程", "mi", 0, 200000, { whole: true }),
      dollar("overage", "超里程费 / mi"),
      dollar("leaseWear", "退车磨损预估"),
      dollar("exitFee", "提前解约结清额", { full: true, optional: true, hint: "仅用于比较期在租约中途结束的情况。输入 0 表示无结清额。" }),
    ],
  },
  {
    title: "保险、保养与注册",
    fields: [
      dollar("insurance", "年保险"), dollar("maintenance", "年保养与维修"),
      dollar("registration", "年注册费"), dollar("ownershipTax", "年车辆持有税"),
      dollar("leaseInsurance", "租赁年保险", { optional: true }), dollar("leaseMaintenance", "租赁年保养", { optional: true }),
      dollar("other", "年其他费用", { full: true, hint: "可填停车、过路费等。租赁保险或保养留空时沿用通用金额。" }),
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

function fieldMarkup(field) {
  const { key, label, unit, full, hint, options, min, max, whole, optional } = field;
  const prefix = unit === "$";
  const description = hint ? ` aria-describedby="hint-${key}"` : "";
  const control = options
    ? `<select id="${key}"${description}>${Object.entries(options).map(([value, text]) => `<option value="${value}">${text}</option>`).join("")}</select>`
    : `<input id="${key}" type="number" inputmode="${whole ? "numeric" : "decimal"}" min="${min}" max="${max}" step="${whole ? 1 : "any"}" ${optional ? 'placeholder="可留空"' : "required"}${description}>`;
  return `<div class="field${full ? " full" : ""}" id="field-${key}">
    <label for="${key}">${label}</label>
    <div class="field-control">${prefix ? '<span class="unit prefix" aria-hidden="true">$</span>' : ""}${control}${unit && !prefix ? `<span class="unit" aria-hidden="true">${unit}</span>` : ""}</div>
    ${hint ? `<span class="field-hint" id="hint-${key}">${hint}</span>` : ""}
  </div>`;
}

const fields = groups.flatMap((group) => group.fields);
form.innerHTML = groups.map(({ title, english, open, fields: entries }) => `<details class="config"${open ? " open" : ""}>
  <summary><span>${title}${english ? ` <span class="config-code">${english}</span>` : ""}</span></summary>
  <div class="field-grid">${entries.map(fieldMarkup).join("")}</div>
</details>`).join("");

function storedInputs() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
    return Object.fromEntries(fields.filter(({ key, options, min, max, whole, optional }) => {
      const value = stored?.[key];
      if (options) return Object.hasOwn(options, value);
      if (optional && value === null) return true;
      return Number.isFinite(value) && value >= min && value <= max && (!whole || Number.isInteger(value));
    }).map(({ key }) => [key, stored[key]]));
  } catch {
    byId("storage-status").textContent = "此浏览器未启用参数保存";
    return {};
  }
}

function setInputs(values) {
  fields.forEach(({ key }) => { byId(key).value = values[key] ?? ""; });
}

let result;
let view = "total";

function readAndUpdate() {
  const inputs = {};
  const bad = [];
  for (const { key, options, optional, when, label, min, max } of fields) {
    const control = byId(key);
    const active = !when || [when[1]].flat().includes(byId(when[0]).value);
    byId(`field-${key}`).hidden = !active;
    control.disabled = !active;
    const valid = options || (control.validity.valid && (optional || control.value !== ""));
    control.removeAttribute("aria-invalid");
    if (active && !valid) {
      bad.push(`${label}（${min}–${max}）`);
      control.setAttribute("aria-invalid", "true");
    }
    if (valid) inputs[key] = options ? control.value : control.value === "" ? null : control.valueAsNumber;
  }
  const message = byId("invalid");
  message.hidden = !bad.length;
  if (bad.length) {
    message.textContent = `请检查${bad.join("、")}。结果暂时保留上一次有效的测算。`;
    return;
  }
  try {
    localStorage.setItem(storageKey, JSON.stringify(inputs));
  } catch {
    byId("storage-status").textContent = "参数仅在当前页面有效";
  }
  result = calculate(inputs);
  renderResults();
}

function renderResults() {
  const { scenarios, months, distance } = result;
  const sorted = scenarios.filter(({ available }) => available).sort((a, b) => a.total - b.total);
  const best = sorted[0];
  const next = sorted[1];
  const isTie = Math.abs(best.total - next.total) < 0.5;
  byId("scope").textContent = `${months} 个月 · ${number.format(distance)} mi · USD`;
  byId("scenarios").innerHTML = scenarios.map((scenario) => {
    const { key, available, monthly, total, perMile, notes } = scenario;
    const { title, english, icon } = methods[key];
    const winner = !isTie && best.key === key;
    return `<article class="scenario ${key}${winner ? " best" : ""}">
      <div class="scenario-heading"><span class="scenario-icon">${icon}</span><div class="scenario-name"><h3>${title}</h3><span class="scenario-code">${english}</span></div></div>
      ${available
        ? `<p class="main-figure"><strong>${amount(monthly)}</strong><span> / 月</span></p>
           <p class="card-total">全期成本 <b>${amount(total)}</b></p>
           <p class="card-extra"><span>${perMile === null ? "每英里 —" : `<b>${preciseMoney.format(perMile)}</b> / mi`}</span>${winner ? '<span class="winner-label">成本最低</span>' : ""}</p>`
        : `<p class="unavailable">${notes[0]}</p>`}
    </article>`;
  }).join("");
  const checked = svg('<path d="M20 6 9 17l-5-5"/>');
  const qualifier = sorted.length < scenarios.length ? "在可比较的方案中，" : "";
  byId("insight").innerHTML = `${checked}<p>${qualifier}${isTie
    ? `<strong>${methods[best.key].title}与${methods[next.key].title}</strong>的全期成本最低，差额不足 $0.50。`
    : `按当前参数，<strong>${methods[best.key].title}</strong>的全期成本最低，比${methods[next.key].title}少 <strong>${amount(next.total - best.total)}</strong>。`}</p>`;
  renderChart();
  renderTable();
}

function renderChart() {
  if (!result) return;
  const { scenarios, months } = result;
  const divisor = view === "monthly" ? months : 1;
  const positiveParts = (scenario) => Object.values(scenario.chart).reduce((total, value) => total + Math.max(0, value), 0);
  const values = scenarios.filter(({ available }) => available);
  const max = Math.max(1, ...values.map((scenario) => positiveParts(scenario) / divisor));
  const increment = 10 ** Math.floor(Math.log10(max));
  const top = Math.ceil(max / (increment / 2)) * (increment / 2);
  const containsCredit = values.some(({ chart }) => Object.values(chart).some((value) => value < -0.005));
  byId("legend").innerHTML = Object.entries(parts).map(([key, label]) => `<li><span class="swatch part-${key}"></span>${label}</li>`).join("");
  byId("chart").innerHTML = scenarios.map((scenario) => {
    const segments = Object.entries(scenario.chart ?? {}).filter(([, value]) => value > 0).map(([key, value]) => {
      const label = `${parts[key]} ${amount(value / divisor)}`;
      return `<span class="bar-segment part-${key}" style="width:${value / divisor / top * 100}%" title="${label}"></span>`;
    }).join("");
    const description = scenario.available ? Object.entries(scenario.chart).map(([key, value]) => `${parts[key]} ${amount(value / divisor)}`).join("，") : "待补充参数";
    return `<div class="chart-row"><span class="chart-label">${methods[scenario.key].title}</span><div class="bar" role="img" aria-label="${description}">${segments}</div><span class="chart-value">${scenario.available ? amount(scenario.total / divisor) : "—"}</span></div>`;
  }).join("") + `<div class="chart-axis" aria-hidden="true"><span>$0</span><span>${amount(top / 2)}</span><span>${amount(top)}</span></div>`;
  const note = byId("chart-note");
  note.hidden = !containsCredit;
  note.textContent = containsCredit ? "条形显示正向费用，右侧净成本已扣除负项。负项金额见费用明细。" : "";
}

function renderTable() {
  const { scenarios } = result;
  const detailRows = [
    ["车辆净成本 / 租金", (s) => s.breakdown.vehicle],
    ["贷款利息 / 租赁融资费", (s) => s.breakdown.interest],
    ["销售税", (s) => s.breakdown.tax],
    ["购车、贷款或租约杂费", (s) => s.breakdown.fees],
    ["保险", (s) => s.breakdown.insurance],
    ["保养与维修", (s) => s.breakdown.maintenance],
    ["燃油或电费", (s) => s.breakdown.fuel],
    ["注册费与持有税", (s) => s.breakdown.registration],
    ["其他用车费用", (s) => s.breakdown.other],
    ["名义净支出", (s) => s.nominal, "group-start"],
    ["资金机会成本", (s) => s.breakdown.opportunity],
    ["真实总成本（期末值）", (s) => s.total, "key-row"],
    ["提车时支付", (s) => s.upfront, "group-start"],
    ["合约月供 / 含月缴税月租", (s) => s.payment],
    ["期末卖车收入", (s) => s.endValue],
    ["期末剩余贷款本金", (s) => s.balance],
  ];
  const table = byId("details");
  table.innerHTML = `<thead><tr><th scope="col">费用项</th>${scenarios.map(({ key }) => `<th scope="col">${methods[key].title}</th>`).join("")}</tr></thead>
  <tbody>${detailRows.map(([label, get, style]) => `<tr${style ? ` class="${style}"` : ""}><th scope="row">${label}</th>${scenarios.map((scenario) => `<td>${scenario.available ? amount(get(scenario)) : "—"}</td>`).join("")}</tr>`).join("")}</tbody>`;
  table.parentElement.nextElementSibling?.remove();
  const notes = scenarios.flatMap(({ key, notes }) => notes.map((item) => `${methods[key].title} · ${item}`));
  if (notes.length) {
    const paragraph = document.createElement("p");
    paragraph.className = "table-note";
    paragraph.textContent = notes.join(" ");
    table.parentElement.after(paragraph);
  }
}

form.addEventListener("submit", (event) => event.preventDefault());
form.addEventListener("input", readAndUpdate);
byId("reset").addEventListener("click", () => {
  setInputs(defaults);
  readAndUpdate();
});
document.querySelectorAll("[data-view]").forEach((button, _, buttons) => button.addEventListener("click", () => {
  view = button.dataset.view;
  buttons.forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
  renderChart();
}));
document.querySelector(".help-link").addEventListener("click", () => { byId("method").open = true; });
if (window.location.hash === "#method") byId("method").open = true;
setInputs({ ...defaults, ...storedInputs() });
readAndUpdate();
