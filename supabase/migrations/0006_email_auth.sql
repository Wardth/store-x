-- =============================================================================
-- Bangun Jaya — 0006 email login (tanpa kode konfirmasi)
-- -----------------------------------------------------------------------------
-- Pop-up login memakai nama + email. Profil tetap di public.profiles, sedangkan
-- akunnya dibuat di Supabase Auth (auth.users) dengan email sudah terkonfirmasi
-- sehingga tidak ada email/OTP yang dikirim. Kolom phone dipertahankan untuk
-- kompatibilitas OTP lama & nomor kontak, tetapi boleh kosong untuk akun email.
-- =============================================================================

alter table public.profiles add column email text;
alter table public.profiles add column auth_user_id uuid;

-- Akun email belum tentu punya nomor HP; validasi format phone hanya berlaku
-- saat nilainya diisi (check constraint yang sama tetap aktif).
alter table public.profiles alter column phone drop not null;

alter table public.profiles
  add constraint profiles_email_format_check
  check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$');

alter table public.profiles
  add constraint profiles_contact_check
  check (email is not null or phone is not null);

-- Email disimpan lowercase oleh aplikasi; index tetap case-insensitive.
create unique index profiles_email_key
  on public.profiles (lower(email))
  where email is not null;

create unique index profiles_auth_user_id_key
  on public.profiles (auth_user_id)
  where auth_user_id is not null;

comment on column public.profiles.email is
  'Login email (lowercase). Akun yang dibuat dari pop-up email juga ada di Supabase Auth.';
comment on column public.profiles.auth_user_id is
  'Supabase auth.users id ketika profil terhubung ke Supabase Auth.';
comment on table public.profiles is
  'Buyers and store owners. Created on first email login (Supabase Auth, no confirmation code) or OTP verification.';
