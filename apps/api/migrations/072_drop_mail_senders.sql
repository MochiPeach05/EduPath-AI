-- 2026-11-29 (user: "Xóa phần gửi Microsoft luôn đi xóa hẳn luôn"): every email leaves from the connected Gmail (071), so
-- the staff members' permissions to send from their own school mailbox through Microsoft (Mail.Send token caches, sealed,
-- table ad_mail_senders of 066) go with their table: no code reads them any more, and a stored token that is no longer
-- used should not stay. No foreign key, view or function points at the table; its policies go with it. Without CASCADE:
-- anything unexpected that depended on it makes this migration fail instead of being dropped with it.
-- ad_notification_mail stays: it names the account the automatic emails are queued under (notifications/settings.ts
-- nameQueueOwner), though they leave from the Gmail.
-- The lock is waited for at most 10 s: past that the migration fails and the deploy stops, the running server stays.
SET LOCAL lock_timeout = '10s';

DROP TABLE IF EXISTS public.ad_mail_senders;

COMMENT ON TABLE public.ad_notification_mail IS
  'One row: the account the automatic notifications'' emails are queued under (settings.ts nameQueueOwner); every email leaves from the connected Gmail (ad_mail_gmail).';
