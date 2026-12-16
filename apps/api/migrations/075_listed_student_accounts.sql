-- 2026-12-16 (user, on the students of a class list who never signed in: "CVHT hay Quản trị viên vẫn có quyền thao tác như
-- các bạn sinh viên khác dù sinh viên đã đăng nhập hay chưa vì CVHT nắm giữ mọi thứ của sinh viên mà"). The cố vấn học tập
-- of the class, the Khoa's admins and Ban chủ nhiệm khoa open such a student's page as any student's: EduPath AI makes the
-- student's account then (advisors/repository.ts openListed), precreated like an advisor's (017) but known by the MSSV of
-- the class list (065) instead of a sign-in name, which the school's lists do not have. The student's first Microsoft
-- sign-in binds it by that MSSV (users/postgres-user-repository.ts). Such an account has no email and no sign-in name until
-- then, so no email reaches the student before they sign in; 017 required both of every precreated account.
ALTER TABLE public.users DROP CONSTRAINT users_microsoft_identity_state_check;
ALTER TABLE public.users ADD CONSTRAINT users_microsoft_identity_state_check CHECK (
  (entra_object_id IS NULL AND entra_subject IS NULL
    AND first_login_at IS NULL AND last_login_at IS NULL
    AND ((email IS NOT NULL AND username IS NOT NULL) OR is_student))
  OR
  (entra_object_id IS NOT NULL AND entra_subject IS NOT NULL
    AND first_login_at IS NOT NULL AND last_login_at IS NOT NULL)
);
