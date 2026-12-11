import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../common/student-icons";
import { portalLink } from "../common/portal-link";
import { NOTIFICATIONS_API, NOTIFICATION_POLL_MS, type NotificationType, type StudentNotification } from "../../shared/notification-types";
import { announceSessionExpired } from "../../core/auth-api";
import "./student-notifications.css";

// Thông báo (STU-PROG-04…09, 2026-10-30): the bell of the student header. The badge shows the unread count, read again
// every minute while the tab is visible and whenever the window gets focus. Since 2026-11-03 the bell's popover is the
// whole notification view (user: "cái thông báo giờ chỉ lớn từng này thôi xóa nút xem tất cả thông báo và bên trái thông
// báo sẽ thêm 1 hàng sidebar bao gồm Tất cả, Chưa đọc, Cảnh báo, Kết quả AI, Từ Khoa, Hệ thống"): the filters in a column
// on the left, the list on the right, the detail of one in place of the list with its actions (open the page it points
// to, read / unread, delete with "Hoàn tác"); the drawer it replaced is gone. Notifications live only here (user,
// 2026-10-30: "thông báo xóa đi vì mình có cái icon chuông cái đó là thông báo rồi mà"). Contract: notification-types.ts.

export type NotificationFilter = "all" | "unread" | NotificationType;

/** The filters of the popover's left column, in the order the user listed them. */
export const NOTIFICATION_FILTERS: readonly { id: NotificationFilter; label: string }[] = [
  { id: "all", label: "Tất cả" }, { id: "unread", label: "Chưa đọc" }, { id: "warn", label: "Cảnh báo" },
  { id: "ai", label: "Kết quả AI" }, { id: "khoa", label: "Từ Khoa" }, { id: "sys", label: "Hệ thống" },
];
/** The icon letters and the label of each type: AI, ! (warning), K (Khoa), i (system). */
export const NOTIFICATION_TYPES: Record<NotificationType, { glyph: string; label: string }> = {
  ai: { glyph: "AI", label: "Kết quả AI" }, warn: { glyph: "!", label: "Cảnh báo" }, khoa: { glyph: "K", label: "Từ Khoa" }, sys: { glyph: "i", label: "Hệ thống" },
};
/** Notifications the popover lists for a filter (the latest ones). */
export const LIST_LIMIT = 50;
/** Tìm kiếm thông báo (STU-NOTI-07): the longest search, and how long after the last key the list is asked again. */
export const SEARCH_MAX = 100;
export const SEARCH_DELAY_MS = 300;
/** How long "Hoàn tác" is offered after a delete. */
export const UNDO_MS = 10_000;
/** After the student opens a page, the bell counts again this much later (the page may have written notifications). */
export const NOTIFICATION_RECOUNT_MS = 4_000;

/* ------------------------------------------------------------------ requests */

export class NotificationRequestError extends Error {
  constructor(readonly code: string, readonly status: number) { super(code); this.name = "NotificationRequestError"; }
}
const failures: Record<string, string> = {
  not_found: "Thông báo này không còn nữa.",
  database_required: "Thông báo đang tạm ngưng. Vui lòng thử lại sau.",
  account_unavailable: "Tài khoản của bạn đang bị tạm khóa.",
};
/** The Vietnamese message of a failed request. */
export function notificationErrorText(error: unknown): string {
  if (error instanceof NotificationRequestError) return failures[error.code] ?? "Chưa thực hiện được. Vui lòng thử lại.";
  return "Không kết nối được máy chủ. Vui lòng thử lại.";
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${NOTIFICATIONS_API}${path}`, {
    credentials: "include", cache: "no-store", ...init,
    headers: init.body === undefined ? init.headers : { "Content-Type": "application/json", ...init.headers },
  });
  if (response.status === 401) announceSessionExpired();
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { error?: string };
    throw new NotificationRequestError(body.error ?? "request_failed", response.status);
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

const one = (id: string) => `/${encodeURIComponent(id)}`;
export const notificationsApi = {
  /** order "unread" lists the unread ones first (the popover), else newest first; search keeps those holding all its words. */
  list: (filter: NotificationFilter, limit: number, signal?: AbortSignal, order: "newest" | "unread" = "newest", search = "") =>
    request<{ items: StudentNotification[]; unread: number }>(
      `?filter=${filter}&limit=${limit}${order === "unread" ? "&order=unread" : ""}${search.trim() ? `&q=${encodeURIComponent(search.trim())}` : ""}`, { signal }),
  unreadCount: (signal?: AbortSignal) => request<{ unread: number }>("/unread-count", { signal }),
  read: (id: string) => request<{ notification: StudentNotification }>(`${one(id)}/read`, { method: "POST", body: "{}" }),
  unread: (id: string) => request<{ notification: StudentNotification }>(`${one(id)}/unread`, { method: "POST", body: "{}" }),
  readAll: () => request<{ unread: number }>("/read-all", { method: "POST", body: "{}" }),
  remove: (id: string) => request<void>(one(id), { method: "DELETE" }),
  restore: (id: string) => request<{ notification: StudentNotification }>(`${one(id)}/restore`, { method: "POST", body: "{}" }),
};

/* ------------------------------------------------------------------ text */

/** The bell's accessible name: "Thông báo, 3 chưa đọc". */
export const bellLabel = (unread: number) => (unread > 0 ? `Thông báo, ${unread} chưa đọc` : "Thông báo");
/** The badge on the bell: the count, "99+" past 99. */
export const badgeText = (unread: number) => (unread > 99 ? "99+" : String(unread));
/** The first line of a notification's text, shown under its title so two notifications of one kind never look alike. */
export const notificationExcerpt = (body: string) => body.split("\n").map((line) => line.trim()).find(Boolean) ?? "";

const VIETNAM = "Asia/Ho_Chi_Minh";
const dayKey = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: VIETNAM, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
/** When a notification came, as people say it: "Vừa xong", "10 phút trước", "3 giờ trước", "Hôm qua", "28/10/2026". */
export function notificationTime(iso: string, now: Date = new Date()): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const minutes = Math.floor((now.getTime() - at.getTime()) / 60_000);
  if (minutes < 1) return "Vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;
  if (minutes < 24 * 60 && dayKey(at) === dayKey(now)) return `${Math.floor(minutes / 60)} giờ trước`;
  if (dayKey(at) === dayKey(new Date(now.getTime() - 86_400_000))) return "Hôm qua";
  return new Intl.DateTimeFormat("vi-VN", { timeZone: VIETNAM, day: "2-digit", month: "2-digit", year: "numeric" }).format(at);
}
/** What the popover says when a filter, or a search in it, has nothing to list. */
export function emptyNotificationsText(filter: NotificationFilter, search = ""): string {
  if (search) {
    const where = filter === "all" ? "" : ` trong mục ${NOTIFICATION_FILTERS.find((item) => item.id === filter)?.label ?? ""}`;
    return `Không tìm thấy thông báo nào có “${search}”${where}.`;
  }
  if (filter === "all") return "Chưa có thông báo nào. Khi AI làm xong một việc cho bạn hoặc Khoa gửi thông báo, bạn sẽ thấy ở đây.";
  return filter === "unread" ? "Bạn đã đọc hết thông báo." : "Không có thông báo nào thuộc loại này.";
}

/* ------------------------------------------------------------------ unread count */

/**
 * A count asked less than this long ago answers the next trigger too: a tab coming back fires visibilitychange and
 * focus together, and React's development mode starts the effect twice (2026-11-04: two GET /unread-count at once).
 */
export const NOTIFICATION_FRESH_MS = 2_000;

/**
 * The unread count of the bell: read when the page opens, every NOTIFICATION_POLL_MS while the tab is visible (paused
 * while it is hidden), when the tab comes back and when the window gets focus, unless a count was just asked
 * (NOTIFICATION_FRESH_MS). refresh() always asks; setUnread takes a count a list just read.
 */
/** enabled: false in a cố vấn học tập's tab (advisor-view.ts), where the bell is hidden and the API refuses it. */
export function useUnreadNotifications(enabled = true) {
  const [unread, setUnread] = useState(0);
  const latest = useRef(0);
  const askedAt = useRef(Number.NEGATIVE_INFINITY);
  const refresh = useCallback(() => {
    if (!enabled) return;
    const ticket = ++latest.current;
    askedAt.current = Date.now();
    notificationsApi.unreadCount().then(({ unread: count }) => { if (ticket === latest.current) setUnread(count); }, () => undefined);
  }, [enabled]);
  const take = useCallback((count: number) => { latest.current += 1; setUnread(count); }, []);
  useEffect(() => {
    if (!enabled) return;
    const ask = () => { if (Date.now() - askedAt.current >= NOTIFICATION_FRESH_MS) refresh(); };
    let timer: ReturnType<typeof setInterval> | undefined;
    const stop = () => { if (timer !== undefined) clearInterval(timer); timer = undefined; };
    const start = () => { stop(); timer = setInterval(ask, NOTIFICATION_POLL_MS); };
    const visible = () => document.visibilityState !== "hidden";
    const onVisibility = () => { if (visible()) { ask(); start(); } else stop(); };
    if (visible()) { ask(); start(); }
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", ask);
    return () => { stop(); document.removeEventListener("visibilitychange", onVisibility); window.removeEventListener("focus", ask); };
  }, [refresh, enabled]);
  return { unread, refresh, setUnread: take };
}

/* ------------------------------------------------------------------ views */

/** One notification in a list: its type icon, title, the first line of its text, type and time, and a dot while unread. */
export function NotificationItem({ notification, now, current = false, onSelect }: {
  notification: StudentNotification; now: Date; current?: boolean; onSelect: () => void;
}) {
  const type = NOTIFICATION_TYPES[notification.type];
  const excerpt = notificationExcerpt(notification.body);
  return <button type="button" className={`nt-item nt-${notification.type}${notification.read ? "" : " nt-unread"}`} aria-current={current ? "true" : undefined} onClick={onSelect}>
    <span className="nt-icon" aria-hidden="true">{type.glyph}</span>
    <span className="nt-text">
      <strong>{notification.title}</strong>
      {excerpt && <span className="nt-excerpt">{excerpt}</span>}
      <small>{type.label} · {notificationTime(notification.createdAt, now)}{notification.read ? "" : " · chưa đọc"}</small>
    </span>
    <span className="nt-dot" aria-hidden="true" />
  </button>;
}

/** The detail of one notification and its actions; busy disables them while one runs. */
export function NotificationDetail({ notification, now, busy, error, onBack, onOpenLink, onToggleRead, onDelete }: {
  notification: StudentNotification; now: Date; busy: boolean; error: string;
  onBack: () => void; onOpenLink: (link: string) => void; onToggleRead: () => void; onDelete: () => void;
}) {
  const type = NOTIFICATION_TYPES[notification.type];
  const link = portalLink(notification.link);
  return <article className="nt-detail" aria-labelledby="nt-detail-title">
    <button type="button" className="sw-text-link nt-back" onClick={onBack}>‹ Quay lại danh sách</button>
    <span className={`nt-chip nt-chip-${notification.type}`}>{type.label} · {notificationTime(notification.createdAt, now)}</span>
    <h3 id="nt-detail-title">{notification.title}</h3>
    <p className="nt-body">{notification.body}</p>
    <div className="nt-actions">
      {link && <button type="button" className="sw-primary" onClick={() => onOpenLink(link)}>{notification.linkLabel || "Mở trang liên quan"}</button>}
      <button type="button" className="sw-outline" disabled={busy} onClick={onToggleRead}>{notification.read ? "Đánh dấu chưa đọc" : "Đánh dấu đã đọc"}</button>
      <button type="button" className="sw-outline" disabled={busy} onClick={onDelete}><Icon name="trash" />Xóa</button>
    </div>
    {error && <p className="nt-error" role="alert">{error}</p>}
    <p className="nt-note">Thông báo tự xóa sau 90 ngày.</p>
  </article>;
}

/** Tìm kiếm thông báo (STU-NOTI-07): words of the title or the text, with or without tones. Esc empties the box first. */
export function NotificationSearch({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return <div className="nt-search" role="search">
    <label htmlFor="nt-search-input" className="sr-only">Tìm thông báo</label>
    <Icon name="search" />
    <input ref={input} id="nt-search-input" type="search" value={value} maxLength={SEARCH_MAX} placeholder="Tìm thông báo…" autoComplete="off" spellCheck={false}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !value) return;
        // The header closes the popover on Esc: an emptied box keeps it open.
        event.preventDefault(); event.stopPropagation(); onChange("");
      }} />
    {value && <button type="button" className="nt-search-clear" aria-label="Xóa nội dung tìm kiếm" title="Xóa nội dung tìm kiếm"
      onClick={() => { onChange(""); input.current?.focus(); }}><Icon name="close" /></button>}
  </div>;
}

/**
 * The bell's popover, the whole notification view (user 2026-11-03): the filters in a column on the left, the list of the
 * filter on the right (the latest LIST_LIMIT; "Tất cả" lists the unread ones first so the list shows what the badge
 * counts), and the notification opened in place of the list with its actions. Opening one marks it read. The search box
 * above (STU-NOTI-07) narrows the filter's list to the notifications holding its words. Its heading keeps
 * the id the header's popover is labelled by. onUnread receives every unread count it learns; onNavigate opens a page of
 * the portal (the header closes the popover).
 */
export function NotificationsPanel({ onNavigate, onUnread }: { onNavigate: (link: string) => void; onUnread: (count: number) => void }) {
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const [items, setItems] = useState<StudentNotification[] | null>(null);
  const [unread, setUnread] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [open, setOpen] = useState<StudentNotification | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [undo, setUndo] = useState<{ notification: StudentNotification; index: number } | null>(null);
  const [search, setSearch] = useState("");
  const [asked, setAsked] = useState("");
  const report = useRef(onUnread);
  report.current = onUnread;
  const count = (next: number) => { setUnread(next); report.current(next); };
  // After a change the server says how many are unread: a list read meanwhile may already hold the change.
  const sync = () => { notificationsApi.unreadCount().then(({ unread: next }) => count(next), () => undefined); };

  // The search is asked SEARCH_DELAY_MS after the last key; an emptied box lists the whole filter again at once.
  useEffect(() => {
    const next = search.trim();
    if (!next) { setAsked(""); return; }
    const timer = setTimeout(() => setAsked(next), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setItems(null);
    notificationsApi.list(filter, LIST_LIMIT, controller.signal, filter === "all" ? "unread" : "newest", asked).then((data) => {
      if (controller.signal.aborted) return;
      setItems(data.items); count(data.unread);
    }, (failure: unknown) => { if (!controller.signal.aborted) setError(notificationErrorText(failure)); });
    return () => controller.abort();
  }, [filter, revision, asked]);

  // "Hoàn tác" goes after UNDO_MS.
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [undo]);

  const replace = (next: StudentNotification) => {
    setItems((current) => current?.map((item) => (item.id === next.id ? next : item)) ?? null);
    setOpen((current) => (current?.id === next.id ? next : current));
  };
  const markRead = async (notification: StudentNotification) => {
    if (notification.read) return;
    try {
      const { notification: next } = await notificationsApi.read(notification.id);
      replace(next);
      sync();
    } catch (failure) { setActionError(notificationErrorText(failure)); }
  };
  const choose = (next: NotificationFilter) => { setActionError(""); setOpen(null); setFilter(next); };
  const find = (next: string) => { setActionError(""); setOpen(null); setSearch(next); };
  const select = (notification: StudentNotification) => { setActionError(""); setOpen(notification); void markRead(notification); };
  const toggleRead = async () => {
    if (!open) return;
    setBusy(true); setActionError("");
    try {
      const { notification } = open.read ? await notificationsApi.unread(open.id) : await notificationsApi.read(open.id);
      replace(notification);
      sync();
    } catch (failure) { setActionError(notificationErrorText(failure)); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    if (!open) return;
    const gone = open;
    setBusy(true); setActionError("");
    try {
      await notificationsApi.remove(gone.id);
      const index = items?.findIndex((item) => item.id === gone.id) ?? -1;
      setItems((current) => current?.filter((item) => item.id !== gone.id) ?? null);
      setOpen(null);
      if (!gone.read) sync();
      setUndo({ notification: gone, index });
    } catch (failure) { setActionError(notificationErrorText(failure)); }
    finally { setBusy(false); }
  };
  const restore = async () => {
    if (!undo) return;
    const { notification: gone, index } = undo;
    setUndo(null);
    try {
      const { notification } = await notificationsApi.restore(gone.id);
      setItems((current) => {
        if (!current || current.some((item) => item.id === notification.id)) return current;
        const next = [...current];
        next.splice(index < 0 ? 0 : Math.min(index, next.length), 0, notification);
        return next;
      });
      if (!notification.read) sync();
    } catch (failure) { setActionError(notificationErrorText(failure)); }
  };
  const readAll = async () => {
    setBusy(true); setActionError("");
    try {
      await notificationsApi.readAll();
      setItems((current) => current?.map((item) => ({ ...item, read: true })) ?? null);
      setOpen((current) => (current ? { ...current, read: true } : current));
      count(0);
      if (filter === "unread") setRevision((n) => n + 1);
    } catch (failure) { setActionError(notificationErrorText(failure)); }
    finally { setBusy(false); }
  };

  const now = new Date();
  const shown = items ?? [];
  const unreadCount = unread ?? 0;
  return <div className="nt-panel">
    <h3 id="student-notifications-title">Thông báo{unreadCount > 0 && <span className="nt-count">{unreadCount} chưa đọc</span>}</h3>
    <NotificationSearch value={search} onChange={find} />
    <div className="nt-panel-body">
      <div className="nt-side" role="group" aria-label="Lọc thông báo">
        {NOTIFICATION_FILTERS.map((item) => <button key={item.id} type="button" aria-pressed={filter === item.id} onClick={() => choose(item.id)}>
          <span>{item.label}</span>{item.id === "unread" && unreadCount > 0 && <span className="nt-side-count">{badgeText(unreadCount)}</span>}
        </button>)}
      </div>
      <div className="nt-pane">
        {open ? <NotificationDetail notification={open} now={now} busy={busy} error={actionError} onBack={() => setOpen(null)}
          onOpenLink={onNavigate} onToggleRead={() => void toggleRead()} onDelete={() => void remove()} />
          : error ? <div className="nt-state" role="alert"><p>{error}</p><button type="button" className="sw-outline" onClick={() => setRevision((n) => n + 1)}><Icon name="refresh" />Thử lại</button></div>
            : items === null ? <p className="nt-state" role="status">Đang tải thông báo…</p>
              : shown.length === 0 ? <p className="nt-state">{emptyNotificationsText(filter, asked)}</p>
                : <ul className="nt-list">{shown.map((item) => <li key={item.id}><NotificationItem notification={item} now={now} onSelect={() => select(item)} /></li>)}</ul>}
      </div>
    </div>
    {!open && (unreadCount > 0 || actionError) && <div className="nt-panel-actions">
      {actionError && <p className="nt-error" role="alert">{actionError}</p>}
      {unreadCount > 0 && <button type="button" className="sw-text-link nt-quiet" disabled={busy} onClick={() => void readAll()}>Đánh dấu tất cả đã đọc</button>}
    </div>}
    {asked && items !== null && !open && <p className="sr-only" role="status">{shown.length ? `Tìm thấy ${shown.length} thông báo.` : emptyNotificationsText(filter, asked)}</p>}
    {undo && <div className="nt-toast" role="status"><span>Đã xóa thông báo.</span><button type="button" onClick={() => void restore()}>Hoàn tác</button></div>}
  </div>;
}
