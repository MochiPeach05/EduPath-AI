// The on/off switch of the announcement pages (the email channel and the automatic notifications).

export function Switch({ on, label, busy, disabled, onClick }: { on: boolean; label: string; busy: boolean; disabled: boolean; onClick: () => void }) {
  return <button type="button" role="switch" className="an-switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onClick}>
    <span className="an-switch-track" aria-hidden="true" /><span className="an-switch-label">{busy ? "Đang lưu…" : on ? "Bật" : "Tắt"}</span>
  </button>;
}
