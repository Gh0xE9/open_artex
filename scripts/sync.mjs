// 从 GitHub 重新抓取 ARTEX 相关仓库，更新 data/repos.json，再合并进登记册。
// 用法：GITHUB_TOKEN=ghp_xxx npm run sync
// 未带 token 时走匿名配额（搜索 10 次/分钟、核心 60 次/小时），够跑一轮。

import fs from "node:fs";
import path from "node:path";
import { mergeRegistry } from "./lib.mjs";

const ROOT = process.cwd();
const DATA = path.join(ROOT, "data");
const read = (p, fb) => {
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return fb;
  }
};

const TOKEN = process.env.GITHUB_TOKEN ?? "";
const HEADERS = {
  Accept: "application/vnd.github+json",
  "User-Agent": "artex-2k-registry",
  "X-GitHub-Api-Version": "2022-11-28",
  ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
};

const SEARCHES = [
  "artex in:name,description&sort=stars&order=desc&per_page=100",
  "artex in:name&sort=updated&order=desc&per_page=100",
  "ARTEX 二开&sort=updated&order=desc&per_page=100",
];
// 曾经用过 "artex in:readme"：任何 README 里提到过 ARTEX 的仓库都会被命中——
// star 列表、dotfiles、资讯站、C2 框架全被当成「ARTEX 二开」收了进来。已废弃，勿再加回。

// Cairn 是 ARTEX 的上游框架（oritera/Cairn）。只收 fork 网络和明确提到
// oritera/Cairn 的仓库；单独的 "cairn" 搜索会命中大量同名无关项目，不要用。
const CAIRN_UPSTREAM = "oritera/Cairn";
const CAIRN_SEARCHES = ['"oritera/Cairn" fork:true&sort=updated&order=desc&per_page=100'];

const FORK_SOURCES = [
  { repo: "BaaRai/ARTEX", family: "artex" },
  { repo: "RuoJi6/ARTEX", family: "artex" },
  { repo: CAIRN_UPSTREAM, family: "cairn" },
];

// 新仓库（未人工策展、也不在上一版快照里）必须真的在名字/描述/话题里提到自己的上游。
// 用词边界判定：partex、artextile 这类只是恰好含子串的词不算。
const ARTeX_TOKEN = /(?:^|[^a-z0-9])artex(?![a-z0-9])/i;
const CAIRN_TOKEN = /(?:^|[^a-z0-9])cairn(?![a-z0-9])/i;
// "oritera--Cairn" / "oritera/Cairn" / "oritera-Cairn" 都算明确指向框架
const CAIRN_REF = /oritera[\s/_.-]*cairn/i;
const DEFENSE_HINT = /(detect|defens|ioc|detection|监控|检测|防御|取证|anti-?artex)/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(url, attempt = 0) {
  const res = await fetch(url, { headers: HEADERS });
  if (res.status === 403 || res.status === 429) {
    const reset = res.headers.get("x-ratelimit-reset");
    throw new Error(`GitHub 限流（${res.status}），重置时间 ${reset ? new Date(Number(reset) * 1000).toISOString() : "未知"}。请设置 GITHUB_TOKEN 后重试。`);
  }
  if (!res.ok) {
    if (attempt < 2) {
      await sleep(1500);
      return api(url, attempt + 1);
    }
    throw new Error(`${url} → ${res.status}`);
  }
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    if (attempt < 2) {
      await sleep(1500);
      return api(url, attempt + 1);
    }
    throw new Error(`${url} 返回内容不完整`);
  }
}

const curation = read(path.join(DATA, "curation.json"), {});
const exclude = new Set(read(path.join(DATA, "exclude.json"), []));
const previous = read(path.join(DATA, "repos.json"), []);
const prevByRepo = new Map((Array.isArray(previous) ? previous : []).map((r) => [r.repo, r]));

const found = new Map();
const familyByRepo = new Map();
const rejected = [];

// 已审核过的（人工策展过，或上一版快照里就有）直接放行；
// 新面孔必须自己证明与自己的上游有关，否则只进 rejected.json 等人工复核。
const reviewed = new Set([...Object.keys(curation), ...prevByRepo.keys()]);

function add(r, family = "artex") {
  if (!r || !r.full_name) return;
  if (exclude.has(r.full_name)) return;
  const keepFamily = () => {
    if (found.has(r.full_name)) return;
    familyByRepo.set(
      r.full_name,
      prevByRepo.get(r.full_name)?.family ?? family,
    );
  };
  if (reviewed.has(r.full_name)) {
    keepFamily();
    found.set(r.full_name, r);
    return;
  }
  const blob = `${r.name} ${r.description ?? ""} ${(r.topics ?? []).join(" ")}`;
  const ok =
    family === "cairn"
      ? CAIRN_TOKEN.test(blob) ||
        CAIRN_REF.test(blob) ||
        (r.fork === true &&
          (r.parent?.full_name ?? "").toLowerCase() === CAIRN_UPSTREAM.toLowerCase())
      : ARTeX_TOKEN.test(blob);
  if (!ok) {
    rejected.push({ repo: r.full_name, family, stars: r.stargazers_count ?? 0, desc: r.description ?? "" });
    return;
  }
  keepFamily();
  found.set(r.full_name, r);
}

async function runSearch(spec, family) {
  const [q, ...rest] = spec.split("&");
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&${rest.join("&")}`;
  const data = await api(url);
  (data.items ?? []).forEach((item) => add(item, family));
  console.log(`search ok: ${data.items?.length ?? 0} · ${q}`);
  await sleep(6500);
}

for (const spec of SEARCHES) await runSearch(spec, "artex");
for (const spec of CAIRN_SEARCHES) await runSearch(spec, "cairn");

for (const { repo, family } of FORK_SOURCES) {
  try {
    const items = await api(`https://api.github.com/repos/${repo}/forks?sort=stargazers&per_page=50`);
    items.forEach((item) => add(item, family));
    console.log(`forks ok: ${items.length} · ${repo}`);
  } catch (e) {
    console.warn(`forks skip: ${repo} · ${e.message}`);
  }
  await sleep(1500);
}

// Cairn 上游本身也登记（仅作为谱系起点，不计入二开）
try {
  const upstream = await api(`https://api.github.com/repos/${CAIRN_UPSTREAM}`);
  add(upstream, "cairn");
  console.log(`repo ok: ${CAIRN_UPSTREAM}`);
} catch (e) {
  console.warn(`repo skip: ${CAIRN_UPSTREAM} · ${e.message}`);
}
await sleep(1200);

const repos = [...found.values()].map((r) => {
  const c = curation[r.full_name] ?? {};
  const prev = prevByRepo.get(r.full_name) ?? {};
  return {
    repo: r.full_name,
    name: r.name,
    owner: r.owner.login,
    url: r.html_url,
    desc: (r.description ?? "").trim(),
    stars: r.stargazers_count ?? 0,
    forks: r.forks_count ?? 0,
    lang: r.language ?? null,
    license: r.license?.spdx_id ?? null,
    created: (r.created_at ?? "").slice(0, 10),
    updated: (r.pushed_at ?? r.updated_at ?? "").slice(0, 10),
    topics: (r.topics ?? []).slice(0, 6),
    family: c.family ?? familyByRepo.get(r.full_name) ?? prev.family ?? "artex",
    kind: c.kind ?? prev.kind ?? (DEFENSE_HINT.test(`${r.name} ${r.description ?? ""}`) ? "defense" : "fork"),
    tier: c.tier ?? prev.tier ?? 1,
    tags: c.tags ?? prev.tags ?? [],
    note: c.note ?? prev.note ?? null,
  };
});

// 补回上一版快照里仍在册、但本次搜索未命中的条目：
// 搜索按更新时间/星数只取前 100，排名波动不该让已经编号的仓库从登记册里消失。
// 需要下架的走 data/exclude.json，不靠搜索自然掉落。
const seenRepos = new Set(repos.map((r) => r.repo));
for (const old of Array.isArray(previous) ? previous : []) {
  if (!old?.repo || seenRepos.has(old.repo) || exclude.has(old.repo)) continue;
  repos.push({
    repo: old.repo,
    name: old.name ?? old.repo.split("/")[1],
    owner: old.owner ?? old.repo.split("/")[0],
    url: old.url ?? `https://github.com/${old.repo}`,
    desc: (old.desc ?? "").trim(),
    stars: old.stars ?? 0,
    forks: old.forks ?? 0,
    lang: old.lang ?? null,
    license: old.license ?? null,
    created: old.created ?? "",
    updated: old.updated ?? "",
    topics: old.topics ?? [],
    family: old.family ?? "artex",
    kind: old.kind ?? "fork",
    tier: old.tier ?? 1,
    tags: old.tags ?? [],
    note: old.note ?? null,
  });
  seenRepos.add(old.repo);
}

repos.sort((a, b) => b.stars - a.stars || a.repo.localeCompare(b.repo));
fs.writeFileSync(path.join(DATA, "repos.json"), JSON.stringify(repos, null, 1) + "\n");

// 被挡下的新仓库留档：名字里看不出来和 ARTEX 有什么关系，需要人工过一眼。
// 确认相关就写进 curation.json，下一轮会被 reviewed 放行。
if (rejected.length) {
  const prevRejected = read(path.join(DATA, "rejected.json"), []);
  const merged = new Map((Array.isArray(prevRejected) ? prevRejected : []).map((x) => [x.repo, x]));
  for (const r of rejected) merged.set(r.repo, { ...merged.get(r.repo), ...r, seenAt: new Date().toISOString().slice(0, 10) });
  fs.writeFileSync(path.join(DATA, "rejected.json"), JSON.stringify([...merged.values()], null, 1) + "\n");
  console.log(`rejected: ${rejected.length} new repositories could not be tied to ARTEX -> data/rejected.json`);
}

const metaPath = path.join(DATA, "meta.json");
const meta = read(metaPath, {});
meta.syncedAt = new Date().toISOString().slice(0, 10);
meta.queries = [
  ...SEARCHES.map((q) => q.split("&")[0]),
  ...CAIRN_SEARCHES.map((q) => q.split("&")[0]),
  ...FORK_SOURCES.map((f) => `forks ${f.repo}`),
  `repo ${CAIRN_UPSTREAM}`,
];
fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2) + "\n");

console.log(`snapshot: ${repos.length} repositories`);
const merged = mergeRegistry();
console.log(`registry: ${merged.total} entries, ${merged.added} new`);
