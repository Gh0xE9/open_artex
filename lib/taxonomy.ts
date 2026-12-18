/**
 * 分类常量。刻意与 lib/data.ts 分开：
 * data.ts 会 import registry.json，任何客户端组件只要 import 它，
 * 整份 261 条数据都会被打进浏览器包。这里只放纯常量。
 */

export type Kind =
  | "upstream"
  | "distribution"
  | "fork"
  | "mirror"
  | "defense"
  | "tool"
  | "index";

export const KINDS: Kind[] = [
  "upstream",
  "distribution",
  "fork",
  "mirror",
  "defense",
  "tool",
  "index",
];

/** 谱系：ARTEX 本体二开，以及其上游框架 Cairn 的二开 */
export type Family = "artex" | "cairn";

export const FAMILIES: Family[] = ["artex", "cairn"];

/** 编号前缀判定谱系：CAIRN-2K-#### 属于 Cairn */
export function familyOfId(id: string): Family {
  return /^CAIRN-/i.test(id) ? "cairn" : "artex";
}

/** 列表 / 徽章里的短编号：ARTEX-2K-0014 → 2K-0014，CAIRN-2K-0001 → C2K-0001 */
export function shortId(id: string): string {
  return id.replace(/^ARTEX-2K-/, "2K-").replace(/^CAIRN-2K-/, "C2K-");
}

export type TierRef = { n: number; roman: string };

/** 等级只保留序号与罗马数字，文字标签按语言取自 lib/copy.ts */
export const TIERS: TierRef[] = [
  { n: 1, roman: "Ⅰ" },
  { n: 2, roman: "Ⅱ" },
  { n: 3, roman: "Ⅲ" },
  { n: 4, roman: "Ⅳ" },
  { n: 5, roman: "Ⅴ" },
];

export const tierOf = (n: number): TierRef | null => TIERS[n - 1] ?? null;
