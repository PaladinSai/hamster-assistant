import type { WarframeListItem, WeaponFamilyListItem } from "../../lib/api";
import { baseStatusLabel } from "../../lib/status";

const SYNDICATE_PREFIXES = ["Synoid ", "Sancti ", "Telos "] as const;

/** 英文名归一（去空格标点）；中文勿走此函数。 */
function normEn(s: string): string {
  return s.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
}

function genesisBaseKey(familyKey: string): string {
  for (const p of SYNDICATE_PREFIXES) {
    if (familyKey.startsWith(p)) {
      const rest = familyKey.slice(p.length).trim();
      if (rest) return rest;
    }
  }
  return familyKey;
}

/** 回廊展示名（可能已是中文）↔ 图鉴英/中文名。 */
function nameMatches(
  circuitName: string,
  en: string | null | undefined,
  zh: string | null | undefined,
): boolean {
  const raw = circuitName.trim();
  if (!raw) return false;
  if (zh && zh.trim() === raw) return true;
  if (en) {
    if (en === raw) return true;
    if (normEn(en) === normEn(raw)) return true;
    if (normEn(genesisBaseKey(en)) === normEn(raw)) return true;
  }
  return false;
}

function familyMatchesCircuit(
  f: WeaponFamilyListItem,
  circuitName: string,
): boolean {
  if (nameMatches(circuitName, f.familyKey, f.nameZh)) return true;
  if (nameMatches(circuitName, f.nameEn, f.nameZh)) return true;
  if (nameMatches(circuitName, genesisBaseKey(f.familyKey), null)) return true;
  return f.members.some((m) => nameMatches(circuitName, m.nameEn, m.nameZh));
}

/**
 * 钢铁回廊灵化进度：未获取 / 已获取 / 已灵化。
 * 回廊名常被译成中文，需同时对 nameZh。
 */
export function steelCircuitStatus(
  name: string,
  weaponFamilies: WeaponFamilyListItem[],
): string | null {
  const members = weaponFamilies
    .filter((f) => familyMatchesCircuit(f, name))
    .flatMap((f) => f.members.filter((m) => m.canIncarnon === 1));
  if (!members.length) return null;
  if (members.some((m) => m.incarnon === 1)) return "已灵化";
  if (members.some((m) => m.incarnon === 2)) return "已获取";
  return "未获取";
}

/** 无尽回廊：普通甲（variant=0）获取状态。 */
export function normalCircuitStatus(
  name: string,
  families: WarframeListItem[],
): string | null {
  const base =
    families.find(
      (f) => f.variant === 0 && nameMatches(name, f.familyKey, f.nameZh),
    ) ??
    families.find(
      (f) => f.variant === 0 && nameMatches(name, f.nameEn, f.nameZh),
    );
  if (!base) return null;
  return baseStatusLabel(base.status);
}

export function circuitItemStatus(
  label: string,
  name: string,
  opts: {
    weaponFamilies: WeaponFamilyListItem[];
    families: WarframeListItem[];
  },
): string | null {
  if (label === "钢铁回廊") {
    return steelCircuitStatus(name, opts.weaponFamilies);
  }
  if (label === "无尽回廊") {
    return normalCircuitStatus(name, opts.families);
  }
  return null;
}

/** 钢铁回廊：同族可灵化成员中任选一把，供写入 incarnon。 */
export function resolveSteelCircuitWeaponId(
  name: string,
  weaponFamilies: WeaponFamilyListItem[],
): string | null {
  for (const f of weaponFamilies) {
    if (!familyMatchesCircuit(f, name)) continue;
    const m = f.members.find((x) => x.canIncarnon === 1);
    if (m) return m.weaponId;
  }
  return null;
}

/** 无尽回廊：普通甲（variant=0）。 */
export function resolveNormalCircuitWarframeId(
  name: string,
  families: WarframeListItem[],
): string | null {
  const base =
    families.find(
      (f) => f.variant === 0 && nameMatches(name, f.familyKey, f.nameZh),
    ) ??
    families.find(
      (f) => f.variant === 0 && nameMatches(name, f.nameEn, f.nameZh),
    );
  return base?.warframeId ?? null;
}

export type CircuitToggleTarget =
  | { kind: "incarnon"; id: string; next: number }
  | { kind: "warframe"; id: string; next: number };

/**
 * 本周徽标双击目标。终态（已灵化 / 铸造中·已获取）返回 null。
 * 钢铁：0↔2；无尽：0↔1（蓝图已齐）。
 */
export function circuitToggleTarget(
  label: string,
  name: string,
  opts: {
    weaponFamilies: WeaponFamilyListItem[];
    families: WarframeListItem[];
  },
): CircuitToggleTarget | null {
  if (label === "钢铁回廊") {
    const members = opts.weaponFamilies
      .filter((f) => familyMatchesCircuit(f, name))
      .flatMap((f) => f.members.filter((m) => m.canIncarnon === 1));
    if (!members.length) return null;
    if (members.some((m) => m.incarnon === 1)) return null;
    const id = members[0].weaponId;
    const hasReady = members.some((m) => m.incarnon === 2);
    return { kind: "incarnon", id, next: hasReady ? 0 : 2 };
  }
  if (label === "无尽回廊") {
    const base =
      opts.families.find(
        (f) => f.variant === 0 && nameMatches(name, f.familyKey, f.nameZh),
      ) ??
      opts.families.find(
        (f) => f.variant === 0 && nameMatches(name, f.nameEn, f.nameZh),
      );
    if (!base) return null;
    if (base.status === 2 || base.status === 3) return null;
    return {
      kind: "warframe",
      id: base.warframeId,
      next: base.status === 1 ? 0 : 1,
    };
  }
  return null;
}
