-- 2026-11-29 (người dùng: "tôi không muốn dùng mail này nữa tôi muốn chuyển qua dùng gmail tôi đã tạo 1 gmail … để phục vụ
-- việc gửi mail đi"): every email of EduPath AI (announcements and automatic notifications) leaves from one Gmail account,
-- connected once by an admin on Google's consent page with the scope gmail.send only (mail/gmail.ts).
-- ad_mail_gmail: one row, the connected address, Google's refresh token sealed with a key from SESSION_SECRET (AES-256-GCM,
--   mail/grant-crypto.ts), who connected it and when, and last_error once Google refused the token (connect again).
CREATE TABLE public.ad_mail_gmail (
  id BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),
  address TEXT NOT NULL CHECK (length(address) BETWEEN 3 AND 320),
  refresh_token TEXT NOT NULL,
  connected_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  connected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_error TEXT CHECK (last_error IS NULL OR length(last_error) <= 80)
);

ALTER TABLE public.ad_mail_gmail ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ad_mail_gmail FROM PUBLIC;
DO $$ DECLARE r TEXT; BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=r) THEN
      EXECUTE format('REVOKE ALL ON public.ad_mail_gmail FROM %I', r);
    END IF;
  END LOOP;
END $$;
