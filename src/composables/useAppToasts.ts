import { readonly, ref } from "vue";

export interface AppToastAction {
  label: string;
  kind?: "primary" | "ghost";
  run: () => void;
}

export interface AppToast {
  id: string;
  title: string;
  body: string;
  expiry: string | null;
  /** 势力 tag；有则点击可跳转对应声望页 */
  standingTag: string | null;
  /** 点击打开裂隙页 */
  openFissure: boolean;
  /** 同任务周期内去重 / 关闭后抑制用 */
  dedupeKey?: string | null;
  actions?: AppToastAction[];
}

export interface BountyAlertPayload {
  title: string;
  body: string;
  expiry: string | null;
  tag?: string | null;
}

const toasts = ref<AppToast[]>([]);
const expiryTimers = new Map<string, ReturnType<typeof setTimeout>>();
/** dedupeKey → 抑制到该时间戳（通常为任务 expiry） */
const dismissedUntil = new Map<string, number>();
let seq = 0;

function clearExpiryTimer(id: string) {
  const t = expiryTimers.get(id);
  if (t != null) {
    clearTimeout(t);
    expiryTimers.delete(id);
  }
}

function pruneDismissed(now = Date.now()) {
  for (const [key, until] of dismissedUntil) {
    if (until <= now) dismissedUntil.delete(key);
  }
}

function rememberDismiss(toast: AppToast) {
  const key = toast.dedupeKey?.trim();
  if (!key || !toast.expiry) return;
  const until = Date.parse(toast.expiry);
  if (Number.isNaN(until) || until <= Date.now()) return;
  dismissedUntil.set(key, until);
}

function scheduleExpiry(toast: AppToast) {
  clearExpiryTimer(toast.id);
  if (!toast.expiry) return;
  const end = Date.parse(toast.expiry);
  if (Number.isNaN(end)) return;
  const ms = end - Date.now();
  if (ms <= 0) {
    dismissToast(toast.id);
    return;
  }
  expiryTimers.set(
    toast.id,
    setTimeout(() => {
      expiryTimers.delete(toast.id);
      dismissToast(toast.id);
    }, ms),
  );
}

export interface FissureAlertPayload {
  body: string;
  expiry: string | null;
}

export function pushToast(input: {
  title: string;
  body: string;
  expiry?: string | null;
  standingTag?: string | null;
  openFissure?: boolean;
  dedupeKey?: string | null;
  actions?: AppToastAction[];
}): string | null {
  const dedupeKey = input.dedupeKey?.trim() || null;
  if (dedupeKey) {
    pruneDismissed();
    const until = dismissedUntil.get(dedupeKey);
    if (until != null && until > Date.now()) return null;
    if (toasts.value.some((t) => t.dedupeKey === dedupeKey)) return null;
  }

  const id = `toast-${Date.now()}-${++seq}`;
  const toast: AppToast = {
    id,
    title: input.title,
    body: input.body,
    expiry: input.expiry ?? null,
    standingTag: input.standingTag?.trim() || null,
    openFissure: input.openFissure === true,
    dedupeKey,
    actions: input.actions,
  };
  toasts.value = [...toasts.value, toast];
  scheduleExpiry(toast);
  return id;
}

export function pushBountyAlerts(alerts: BountyAlertPayload[]) {
  for (const a of alerts) {
    const tag = a.tag?.trim() || "";
    const expiry = a.expiry ?? "";
    pushToast({
      title: a.title,
      body: a.body,
      expiry: a.expiry,
      standingTag: a.tag ?? null,
      dedupeKey: `bounty:${tag}:${expiry}`,
    });
  }
}

export function pushFissureAlerts(alerts: FissureAlertPayload[]) {
  for (const a of alerts) {
    const expiry = a.expiry ?? "";
    pushToast({
      title: "裂隙",
      body: a.body,
      expiry: a.expiry,
      openFissure: true,
      dedupeKey: `fissure:${a.body}:${expiry}`,
    });
  }
}

export function dismissToast(id: string) {
  const toast = toasts.value.find((t) => t.id === id);
  if (toast) rememberDismiss(toast);
  clearExpiryTimer(id);
  toasts.value = toasts.value.filter((t) => t.id !== id);
}

export function clearToasts() {
  for (const toast of toasts.value) {
    rememberDismiss(toast);
    clearExpiryTimer(toast.id);
  }
  toasts.value = [];
}

/** AppShell / ToastStack 共用单例列表。 */
export function useAppToasts() {
  return {
    toasts: readonly(toasts),
    pushToast,
    pushBountyAlerts,
    pushFissureAlerts,
    dismissToast,
    clearToasts,
  };
}
