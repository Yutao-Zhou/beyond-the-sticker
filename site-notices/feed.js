export const publicFeed = "https://yutaozhou.com/site-notices/notices.json";

function translations(value) {
  const result = {};
  for (const language of ["zh", "en"]) {
    const copy = value?.[language];
    if (typeof copy?.title !== "string" || !copy.title.trim() ||
        typeof copy.summary !== "string" || !copy.summary.trim()) continue;
    result[language] = {
      title: copy.title.slice(0, 150),
      summary: copy.summary.slice(0, 600),
      body: Array.isArray(copy.body) ? copy.body.filter(line => typeof line === "string")
        .slice(0, 12).map(line => line.slice(0, 1000)) : [],
    };
  }
  if (!result.en && !result.zh) return null;
  return { en: result.en ?? result.zh, zh: result.zh ?? result.en };
}

function time(value) {
  return typeof value === "string" && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(value) ? Date.parse(value) : NaN;
}

export function parseFeed(data, site, shared = false) {
  const records = Array.isArray(data?.entries) && data.version === 1 ? data.entries : [];
  const result = [];
  const seen = new Set();
  for (const item of records) {
    if (typeof item?.id !== "string" || !/^[a-z0-9][a-z0-9-]{0,90}$/.test(item.id) ||
        typeof item.date !== "string" || !/^\d{4}-\d\d-\d\d$/.test(item.date) ||
        !["service", "feature"].includes(item.category)) continue;
    if (shared && (!Array.isArray(item.sites) ||
        (!item.sites.includes("*") && !item.sites.includes(site)))) continue;
    const copy = translations(item);
    if (!copy) continue;
    const startsAt = item.startsAt == null ? null : time(item.startsAt);
    const expiresAt = item.expiresAt == null ? null : time(item.expiresAt);
    if (!Number.isFinite(startsAt ?? 0) || !Number.isFinite(expiresAt ?? 0) ||
        (startsAt !== null && expiresAt !== null && expiresAt <= startsAt)) continue;
    const id = (shared ? "shared-" : "site-") + item.id;
    if (seen.has(id)) continue;
    seen.add(id);
    result.push({
      id, date: item.date, category: item.category, ...copy, startsAt, expiresAt,
      pinned: item.pinned === true, banner: item.banner === true, notify: item.notify !== false,
    });
  }
  return result;
}

export function sortFeed(items) {
  return [...items].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
    b.date.localeCompare(a.date));
}

export function published(item, now) {
  return item.startsAt == null || item.startsAt <= now;
}

export function current(item, now) {
  return published(item, now) && (item.expiresAt == null || item.expiresAt > now);
}

export async function getFeed(url, site, shared = false) {
  const response = await fetch(url, {
    credentials: shared ? "omit" : "same-origin",
    cache: "no-cache",
    signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(5000) : undefined,
  });
  if (!response.ok) throw new Error(`Notice feed returned HTTP ${response.status}`);
  return parseFeed(await response.json(), site, shared);
}
