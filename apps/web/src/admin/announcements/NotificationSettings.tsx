// The automatic notifications page (Thông báo tự động): the kinds with their switches and the Gmail connection.

import { useEffect, useState, type ReactNode } from "react";
import { Modal, Status, useData } from "../common/admin-ui";
import { Icon } from "../common/admin-account-shared";
import { ANNOUNCEMENTS_API, type AutoMailState, type EmailStats, type NotificationSetting } from "../../shared/notification-types";
import { announcementRequest, plainCode } from "./announcement-api";
import { number, sentTime } from "./announcement-text";
import { Switch } from "./AnnouncementSwitch";

/* ------------------------------------------------------------------ Thông báo tự động (AD-NOTI-06) */

/** The faculty's announcements: always in the bell, their email chosen when each is sent (the API has no setting for them). */
export const ANNOUNCEMENT_ROW = {
  label: "Thông báo của Khoa",
  detail: "Thông báo gửi từ trang Gửi thông báo; email được chọn khi gửi từng thông báo. Muốn ngừng một thông báo, hãy thu hồi nó ở trang Thông báo đã gửi.",
};

/** "Đang bật cả 7 loại thông báo tự động." or "Đang tắt 1 trong 7 loại thông báo tự động; 2 loại gửi kèm email." */
export const settingsSummary = (items: readonly Pick<NotificationSetting, "enabled" | "email">[]) => {
  const off = items.filter((item) => !item.enabled).length;
  const emailed = items.filter((item) => item.email).length;
  const head = off ? `Đang tắt ${number(off)} trong ${number(items.length)} loại thông báo tự động` : `Đang bật cả ${number(items.length)} loại thông báo tự động`;
  return `${head}${emailed ? `; ${number(emailed)} loại gửi kèm email` : ""}.`;
};

/** "12 đã gửi · 1 lỗi": a kind's emails of the last 30 days; null when there were none. */
export function emailStatsText(stats: EmailStats): string | null {
  const parts = [
    stats.sent ? `${number(stats.sent)} đã gửi` : "", stats.pending ? `${number(stats.pending)} đang gửi` : "",
    stats.failed ? `${number(stats.failed)} lỗi` : "", stats.noAddress ? `${number(stats.noAddress)} chưa có email` : "",
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}
const sumStats = (items: readonly NotificationSetting[]): EmailStats => items.reduce((total, item) => ({
  sent: total.sent + item.emails.sent, pending: total.pending + item.emails.pending, failed: total.failed + item.emails.failed,
  noAddress: total.noAddress + item.emails.noAddress,
}), { sent: 0, pending: 0, failed: 0, noAddress: 0 });

/** What came back from Google's page, above the page: green when it went well. */
function OutcomeBanner({ outcome }: { outcome: { ok: boolean; text: string } | null }) {
  if (!outcome) return null;
  return outcome.ok
    ? <div className="an-success" role="status"><Icon name="check" /><p>{outcome.text}</p></div>
    : <p className="admin-error" role="alert">{outcome.text}</p>;
}

/**
 * What Google's page came back with after "Kết nối Gmail" (?gmail=…&code=…, auth/router.ts /google/callback), as the
 * page says it; null for any other address.
 */
export function gmailOutcome(search: string): { ok: boolean; text: string } | null {
  const params = new URLSearchParams(search);
  const raw = plainCode(params.get("code"));
  switch (params.get("gmail")) {
    case "connected": return { ok: true, text: "Đã kết nối Gmail. Từ giờ mọi email của EduPath AI gửi từ hộp thư này. Bấm “Gửi email thử cho chính tôi” ở trang Gửi thông báo để kiểm tra." };
    case "denied": return { ok: false, text: "Bạn chưa cho phép EduPath AI gửi thư nên chưa kết nối Gmail. Hãy bấm “Kết nối Gmail” và chọn Cho phép." };
    case "expired": return { ok: false, text: "Yêu cầu bị hủy vì để quá 10 phút ở trang Google. Hãy kết nối lại." };
    case "signed_out": return { ok: false, text: "Phiên đăng nhập EduPath AI đã hết trong lúc ở trang Google. Hãy đăng nhập lại rồi kết nối lại." };
    case "failed": return raw === "scope_missing"
      ? { ok: false, text: "Google chưa cấp quyền gửi thư vì ô “Gửi email thay mặt bạn” chưa được chọn. Hãy kết nối lại và đánh dấu quyền này." }
      : { ok: false, text: `Chưa kết nối được Gmail${raw ? ` (mã ${raw})` : ""}. Hãy thử lại.` };
    default: return null;
  }
}

/** What Google's page came back with, once (?gmail=…), taken out of the address so a reload does not repeat it. */
function useGmailOutcome() {
  const [outcome] = useState(() => (typeof window === "undefined" ? null : gmailOutcome(window.location.search)));
  useEffect(() => {
    if (!outcome) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("gmail");
    url.searchParams.delete("code");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, [outcome]);
  return outcome;
}

/**
 * The kinds of automatic notifications: a switch for the bell and one for the email of each (Việc làm thay sinh viên is
 * always in the bell), then the faculty's announcements, always on with their email chosen when sent.
 */
export function SettingsList({ items, canManage, saving, emailReady, onBell, onEmail }: {
  items: NotificationSetting[]; canManage: boolean; saving: string | null; emailReady: boolean;
  onBell: (item: NotificationSetting) => void; onEmail: (item: NotificationSetting) => void;
}) {
  return <>
    <div className="an-settings-head" aria-hidden="true"><span>Loại thông báo</span><span>Trong EduPath AI</span><span>Email</span></div>
    <ul className="an-settings-list">
      {items.map((item) => {
        const stats = emailStatsText(item.emails);
        // Off can always be pressed; on needs the bell on and a mailbox that can send.
        const emailOff = !canManage || saving !== null || (!item.email && (!item.enabled || !emailReady));
        return <li key={item.key}>
          <div className="an-setting-text">
            <strong>{item.label}</strong>
            <p>{item.detail}</p>
            {item.updatedAt && <small>Cập nhật lúc {sentTime(item.updatedAt)}{item.updatedBy ? ` · ${item.updatedBy}` : ""}</small>}
            {stats && <small className="an-setting-stats">Email 30 ngày qua: {stats}</small>}
          </div>
          <div className="an-setting-control" data-label="Trong EduPath AI">{item.bellLocked
            ? <span className="an-always">Luôn bật</span>
            : <Switch on={item.enabled} label={`${item.label}: thông báo trong EduPath AI`} busy={saving === `${item.key}:bell`}
              disabled={!canManage || saving !== null} onClick={() => onBell(item)} />}</div>
          <div className="an-setting-control" data-label="Email">
            <Switch on={item.email} label={`${item.label}: gửi kèm email`} busy={saving === `${item.key}:email`} disabled={emailOff} onClick={() => onEmail(item)} />
          </div>
        </li>;
      })}
      <li className="an-setting-fixed">
        <div className="an-setting-text"><strong>{ANNOUNCEMENT_ROW.label}</strong><p>{ANNOUNCEMENT_ROW.detail}</p></div>
        <div className="an-setting-control" data-label="Trong EduPath AI"><span className="an-always">Luôn bật</span></div>
        <div className="an-setting-control" data-label="Email"><span className="an-always">Chọn khi gửi</span></div>
      </li>
    </ul>
  </>;
}

/**
 * Thông báo tự động with Gmail (2026-11-29, user: "tôi muốn chuyển qua dùng gmail"): the one Gmail every email leaves from,
 * connected once on Google's page with the right to send only, and how the automatic emails of the last 30 days went.
 */
export function GmailPanel({ mail, stats, canManage, busy, onConnect, onDisconnect, onRetry }: {
  mail: AutoMailState; stats: EmailStats; canManage: boolean; busy: "connect" | "disconnect" | "retry" | null;
  onConnect: () => void; onDisconnect: () => void; onRetry: () => void;
}) {
  if (!mail.available) return <div className="an-automail"><p className="an-email-text">Máy chủ chưa bật chức năng gửi email.</p></div>;
  const gmail = mail.gmail;
  const ready = Boolean(gmail && !gmail.lastError);
  let text: ReactNode;
  if (!gmail) text = "Chưa kết nối Gmail. Bấm “Kết nối Gmail”, đăng nhập hộp thư Gmail của EduPath AI rồi bấm Cho phép. EduPath AI chỉ được gửi thư, không đọc được hộp thư.";
  else if (!ready) text = <>Google không còn cho phép gửi thư từ <strong>{gmail.address}</strong> (quyền đã bị gỡ hoặc hết hạn) nên email đang chưa gửi được. Bấm “Kết nối lại”.</>;
  else text = <>Mọi email (thông báo của Khoa và thông báo tự động) gửi từ <strong>{gmail.address}</strong>. EduPath AI chỉ có quyền gửi thư, không đọc được hộp thư.</>;
  const totals = emailStatsText(stats);
  return <div className={`an-automail${gmail && !ready ? " an-automail-warn" : ""}`}>
    <div className="an-automail-text">
      <strong>Hộp thư gửi email (Gmail)</strong>
      <p className={`an-email-text${gmail && !ready ? " an-email-warn" : ""}`}>{text}</p>
      {gmail && <small className="an-email-hint">Kết nối lúc {sentTime(gmail.connectedAt)}{gmail.connectedBy ? ` · ${gmail.connectedBy}` : ""}.</small>}
      <small className="an-email-hint">{totals ? `Email tự động 30 ngày qua: ${totals}.` : "30 ngày qua chưa gửi email tự động nào."}</small>
    </div>
    <div className="an-email-actions">
      {!ready && <button type="button" className="am-outline" disabled={!canManage || busy !== null} onClick={onConnect}>
        <Icon name="mail" /> {busy === "connect" ? "Đang mở trang Google…" : gmail ? "Kết nối lại" : "Kết nối Gmail"}</button>}
      {gmail && <button type="button" className="am-outline" disabled={!canManage || busy !== null} onClick={onDisconnect}>
        <Icon name="lock" /> {busy === "disconnect" ? "Đang ngắt…" : "Ngắt kết nối"}</button>}
      {ready && stats.failed > 0 && <button type="button" className="am-outline" disabled={!canManage || busy !== null} onClick={onRetry}>
        <Icon name="refresh" /> {busy === "retry" ? "Đang xếp lại…" : `Gửi lại email lỗi (${number(stats.failed)})`}</button>}
    </div>
  </div>;
}

export function NotificationSettings({ canManage }: { canManage: boolean }) {
  const remote = useData<{ items: NotificationSetting[]; mail?: AutoMailState }>(`${ANNOUNCEMENTS_API}/settings`);
  const [saved, setSaved] = useState<Record<string, NotificationSetting>>({});
  const [mailState, setMailState] = useState<AutoMailState | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [busy, setBusy] = useState<"connect" | "disconnect" | "retry" | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirming, setConfirming] = useState<NotificationSetting | null>(null);
  const gmailBack = useGmailOutcome();
  const items = (remote.data?.items ?? []).map((item) => saved[item.key] ?? item);
  const mail: AutoMailState = mailState ?? remote.data?.mail ?? { available: false, gmail: null };
  const save = async (item: NotificationSetting, change: { enabled?: boolean; email?: boolean }, slot: string) => {
    setSaving(slot); setError(""); setNotice("");
    try {
      const result = await announcementRequest<{ setting: NotificationSetting; mail?: AutoMailState }>(`/settings/${encodeURIComponent(item.key)}`, {
        method: "PUT", body: JSON.stringify(change),
      });
      setSaved((current) => ({ ...current, [result.setting.key]: result.setting }));
      if (result.mail) setMailState(result.mail);
    } catch (failure) { setError((failure as Error).message); }
    finally { setSaving(null); }
  };
  const retry = async () => {
    setBusy("retry"); setError(""); setNotice("");
    try {
      const result = await announcementRequest<{ requeued: number; items: NotificationSetting[] }>("/settings/retry-emails", { method: "POST", body: "{}" });
      setSaved(Object.fromEntries(result.items.map((item) => [item.key, item])));
      setNotice(result.requeued ? `Đã xếp ${number(result.requeued)} email để gửi lại.` : "Không còn email lỗi nào để gửi lại.");
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(null); }
  };
  // Gmail (2026-11-29): Google's page, then back here with ?gmail=…; disconnecting asks first.
  const connectGmail = async () => {
    setBusy("connect"); setError(""); setNotice("");
    try {
      const started = await announcementRequest<{ url: string }>("/gmail/connect", { method: "POST", body: "{}" });
      window.location.assign(started.url);
    } catch (failure) { setError((failure as Error).message); setBusy(null); }
  };
  const disconnectGmail = async () => {
    setBusy("disconnect"); setError(""); setNotice("");
    try {
      const result = await announcementRequest<{ mail: AutoMailState }>("/gmail", { method: "DELETE" });
      setMailState(result.mail);
      setDisconnecting(false);
      setNotice("Đã ngắt kết nối Gmail. Email sẽ không được gửi cho đến khi một quản trị viên kết nối lại.");
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(null); }
  };
  const from = mail.gmail?.address ?? null;
  const emailReady = Boolean(mail.gmail && !mail.gmail.lastError);
  return <section className="cm-workspace an-workspace">
    <OutcomeBanner outcome={gmailBack} />
    <section className="cm-panel an-settings" aria-labelledby="an-settings-title">
      <div className="an-panel-head">
        <h2 id="an-settings-title">Thông báo tự động gửi sinh viên</h2>
        <p>Bật hoặc tắt từng loại thông báo EduPath AI tự gửi vào chuông thông báo của sinh viên, và chọn loại nào gửi kèm email trường của sinh viên. Tắt chỉ dừng thông báo mới; thông báo sinh viên đã nhận vẫn giữ nguyên.</p>
      </div>
      {!canManage && <p className="an-readonly" role="note">Bạn chỉ có quyền xem. Quản trị viên mới thay đổi được cài đặt.</p>}
      <Status {...remote} />
      {remote.data && <>
        <GmailPanel mail={mail} stats={sumStats(items)} canManage={canManage} busy={busy}
          onConnect={() => void connectGmail()} onDisconnect={() => setDisconnecting(true)} onRetry={() => void retry()} />
        <p className="an-settings-count" role="status">{settingsSummary(items)}</p>
        <SettingsList items={items} canManage={canManage} saving={saving} emailReady={emailReady}
          onBell={(item) => void save(item, { enabled: !item.enabled }, `${item.key}:bell`)}
          onEmail={(item) => (item.email ? void save(item, { email: false }, `${item.key}:email`) : setConfirming(item))} />
        {notice && <p className="an-email-ok" role="status">{notice}</p>}
      </>}
      {error && <p className="admin-error" role="alert">{error}</p>}
    </section>
    {disconnecting && mail.gmail && <Modal title="Ngắt kết nối Gmail" size="sm" busy={busy === "disconnect"} onClose={() => setDisconnecting(false)}>
      <div className="cm-dialog-body cm-form">
        <strong>{mail.gmail.address}</strong>
        <p>EduPath AI sẽ xóa ngay quyền gửi thư từ hộp thư này. Từ lúc đó không email nào được gửi cho đến khi một quản trị viên kết nối lại; email đang chờ sẽ chuyển thành lỗi và gửi lại được sau khi kết nối lại.</p>
        <p>Muốn gỡ hẳn quyền của EduPath AI, vào tài khoản Google → Bảo mật → Ứng dụng bên thứ ba.</p>
        <div className="cm-actions cm-dialog-actions">
          <button type="button" className="am-outline" disabled={busy === "disconnect"} onClick={() => setDisconnecting(false)}><Icon name="close" /> Hủy</button>
          <button type="button" className="am-primary am-delete" disabled={busy === "disconnect"} onClick={() => void disconnectGmail()}>
            <Icon name="lock" /> {busy === "disconnect" ? "Đang ngắt…" : "Ngắt kết nối"}</button>
        </div>
      </div>
    </Modal>}
    {confirming && <Modal title="Gửi kèm email" size="sm" busy={saving !== null} onClose={() => setConfirming(null)}>
      <div className="cm-dialog-body cm-form">
        <strong>{confirming.label}</strong>
        <p>Từ giờ, mỗi thông báo “{confirming.label}” mới cũng được gửi đến email trường của sinh viên{from ? `, từ hộp thư ${from}` : ""}.</p>
        <p className="an-confirm-email"><Icon name="mail" /><span>Mỗi sinh viên nhận một email riêng, gửi dần khoảng 25 thư mỗi phút. Email đã gửi không thu hồi được; tắt Email chỉ hủy những email chưa gửi.</span></p>
        <div className="cm-actions cm-dialog-actions">
          <button type="button" className="am-outline" disabled={saving !== null} onClick={() => setConfirming(null)}><Icon name="close" /> Hủy</button>
          <button type="button" className="am-primary" disabled={saving !== null} onClick={async () => {
            await save(confirming, { email: true }, `${confirming.key}:email`);
            setConfirming(null);
          }}><Icon name="mail" /> {saving ? "Đang bật…" : "Bật email"}</button>
        </div>
      </div>
    </Modal>}
  </section>;
}
