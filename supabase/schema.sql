-- HEMIS Davomat Tizimi — Supabase PostgreSQL sxemasi, RLS va xavfsiz RPC funksiyalari
-- Ushbu faylni Supabase Dashboard -> SQL Editor bo'limiga nusxalab "Run" tugmasini bosing.
-- Faylni qayta ishga tushirish xavfsiz: mavjud ma'lumotlar o'chmaydi, faqat funksiyalar yangilanadi.
-- Sinov uchun namuna guruh/ustoz/talabalar kerak bo'lsa, keyin supabase/demo_data.sql ni ham ishga tushiring.

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 1. Jadvallar
CREATE TABLE IF NOT EXISTS public.app_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  absence_threshold_percent INTEGER NOT NULL DEFAULT 20 CHECK (absence_threshold_percent BETWEEN 1 AND 100)
);

CREATE TABLE IF NOT EXISTS public.groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.app_users (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('admin', 'teacher', 'student')),
  full_name TEXT NOT NULL,
  login TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  group_id TEXT REFERENCES public.groups(id) ON DELETE SET NULL,
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Eski versiyadan yangilanganda ustunlarni qo'shish
ALTER TABLE public.app_users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT TRUE;
-- Ustozga guruhlarni boshqarish ruxsati (admin har bir ustozga alohida beradi)
ALTER TABLE public.app_users ADD COLUMN IF NOT EXISTS can_manage_groups BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS public.app_sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Login urinishlari (parolni taxmin qilib topishdan himoya)
CREATE TABLE IF NOT EXISTS public.login_attempts (
  id BIGSERIAL PRIMARY KEY,
  login TEXT NOT NULL,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS login_attempts_login_time_idx ON public.login_attempts (login, attempted_at);

CREATE TABLE IF NOT EXISTS public.lessons (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  group_id TEXT NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  teacher_id TEXT NOT NULL REFERENCES public.app_users(id) ON DELETE RESTRICT,
  default_time TEXT NOT NULL DEFAULT '14:00',
  weekly_schedule JSONB NOT NULL DEFAULT '{}'::jsonb
);
-- Haftalik jadval: {"1":"14:00","3":"14:00","5":"16:00"} — kalit hafta kuni (0 = yakshanba, 1 = dushanba ... 6 = shanba).
-- Bo'sh {} bo'lsa — dars har kuni default_time da (eski darslar shunday ishlashda davom etadi).
ALTER TABLE public.lessons ADD COLUMN IF NOT EXISTS weekly_schedule JSONB NOT NULL DEFAULT '{}'::jsonb;
-- Bir martalik dars: shu sana to'ldirilgan bo'lsa, dars faqat shu kuni (default_time soatida) bo'ladi
ALTER TABLE public.lessons ADD COLUMN IF NOT EXISTS once_date DATE;
-- Dars turi: 'lecture' = ma'ruza, 'seminar' = seminar. Davomat va hisob shu bo'yicha alohida yuritiladi.
-- Eski darslar turi fan nomidan aniqlanadi (faqat bir marta, tur hali bo'sh bo'lganda).
ALTER TABLE public.lessons ADD COLUMN IF NOT EXISTS lesson_type TEXT;
UPDATE public.lessons
SET lesson_type = CASE WHEN subject ILIKE '%seminar%' THEN 'seminar' ELSE 'lecture' END
WHERE lesson_type IS NULL;
ALTER TABLE public.lessons ALTER COLUMN lesson_type SET DEFAULT 'lecture';
ALTER TABLE public.lessons ALTER COLUMN lesson_type SET NOT NULL;
ALTER TABLE public.lessons DROP CONSTRAINT IF EXISTS lessons_lesson_type_check;
ALTER TABLE public.lessons ADD CONSTRAINT lessons_lesson_type_check CHECK (lesson_type IN ('lecture', 'seminar'));

CREATE TABLE IF NOT EXISTS public.lesson_time_overrides (
  lesson_id TEXT NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  att_date DATE NOT NULL,
  lesson_time TEXT NOT NULL,
  PRIMARY KEY (lesson_id, att_date)
);

CREATE TABLE IF NOT EXISTS public.attendance_sessions (
  id TEXT PRIMARY KEY,
  lesson_id TEXT NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  att_date DATE NOT NULL,
  lesson_time TEXT NOT NULL,
  teacher_id TEXT REFERENCES public.app_users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (lesson_id, att_date)
);
-- Ustoz o'chirilganda uning eski davomat yozuvlari saqlanib qolsin (eski versiyani ham tuzatadi)
ALTER TABLE public.attendance_sessions ALTER COLUMN teacher_id DROP NOT NULL;
ALTER TABLE public.attendance_sessions DROP CONSTRAINT IF EXISTS attendance_sessions_teacher_id_fkey;
ALTER TABLE public.attendance_sessions
  ADD CONSTRAINT attendance_sessions_teacher_id_fkey
  FOREIGN KEY (teacher_id) REFERENCES public.app_users(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.attendance_records (
  session_id TEXT NOT NULL REFERENCES public.attendance_sessions(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('Keldi', 'Kelmadi', 'Sababli')),
  PRIMARY KEY (session_id, student_id)
);

-- Talabaning o'z belgisi: "Keldim" (came) yoki "Kira olmayman" + sabab (absent).
-- Bu hali davomat emas: davomatni faqat ustoz (yoki admin) saqlaganda yoziladi.
CREATE TABLE IF NOT EXISTS public.attendance_requests (
  lesson_id TEXT NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  att_date DATE NOT NULL,
  student_id TEXT NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('came', 'absent')),
  reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (lesson_id, att_date, student_id)
);

-- Uy vazifalari: ustoz guruhga vazifa beradi va har bir talaba topshirgan-topshirmaganini belgilaydi
CREATE TABLE IF NOT EXISTS public.assignments (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  teacher_id TEXT REFERENCES public.app_users(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  due_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS assignments_group_idx ON public.assignments (group_id);

CREATE TABLE IF NOT EXISTS public.assignment_results (
  assignment_id TEXT NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('Topshirdi', 'Topshirmadi')),
  PRIMARY KEY (assignment_id, student_id)
);

-- 2. To'g'ridan-to'g'ri jadvalga kirishni yopish (hamma amal RPC orqali tekshiriladi)
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_time_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignment_results ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.app_settings FROM anon, authenticated;
REVOKE ALL ON TABLE public.groups FROM anon, authenticated;
REVOKE ALL ON TABLE public.app_users FROM anon, authenticated;
REVOKE ALL ON TABLE public.app_sessions FROM anon, authenticated;
REVOKE ALL ON TABLE public.login_attempts FROM anon, authenticated;
REVOKE ALL ON SEQUENCE public.login_attempts_id_seq FROM anon, authenticated;
REVOKE ALL ON TABLE public.lessons FROM anon, authenticated;
REVOKE ALL ON TABLE public.lesson_time_overrides FROM anon, authenticated;
REVOKE ALL ON TABLE public.attendance_sessions FROM anon, authenticated;
REVOKE ALL ON TABLE public.attendance_records FROM anon, authenticated;
REVOKE ALL ON TABLE public.attendance_requests FROM anon, authenticated;
REVOKE ALL ON TABLE public.assignments FROM anon, authenticated;
REVOKE ALL ON TABLE public.assignment_results FROM anon, authenticated;

-- 3. Yordamchi funksiyalar (tashqaridan chaqirib bo'lmaydi — pastda REVOKE qilingan)
CREATE OR REPLACE FUNCTION public._require_session_user(p_token TEXT)
RETURNS public.app_users
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user public.app_users;
BEGIN
  IF p_token IS NULL OR length(trim(p_token)) = 0 THEN
    RAISE EXCEPTION 'Avtorizatsiya talab qilinadi' USING ERRCODE = '28000';
  END IF;

  SELECT u.* INTO v_user
  FROM public.app_sessions s
  JOIN public.app_users u ON u.id = s.user_id
  WHERE s.token = p_token AND s.expires_at > NOW();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sessiya muddati tugagan yoki noto''g''ri. Qaytadan kiring.' USING ERRCODE = '28000';
  END IF;

  RETURN v_user;
END;
$$;

CREATE OR REPLACE FUNCTION public._require_role(p_token TEXT, p_role TEXT)
RETURNS public.app_users
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user public.app_users;
BEGIN
  v_user := public._require_session_user(p_token);
  IF v_user.role <> p_role THEN
    RAISE EXCEPTION '%', CASE p_role
      WHEN 'admin' THEN 'Faqat admin uchun ruxsat berilgan'
      WHEN 'teacher' THEN 'Faqat ustoz uchun ruxsat berilgan'
      ELSE 'Ruxsat berilmagan'
    END USING ERRCODE = '42501';
  END IF;
  IF v_user.must_change_password THEN
    RAISE EXCEPTION 'Avval parolingizni almashtiring.' USING ERRCODE = '42501';
  END IF;
  RETURN v_user;
END;
$$;

-- Soat formati: SS:DD (masalan 09:30, 14:00)
CREATE OR REPLACE FUNCTION public._validate_time(p_time TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
BEGIN
  IF p_time IS NULL OR trim(p_time) !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN
    RAISE EXCEPTION 'Soat noto''g''ri formatda. Masalan: 09:30 yoki 14:00' USING ERRCODE = '22023';
  END IF;
  RETURN trim(p_time);
END;
$$;

-- Haftalik jadvalni tekshirib, tartibga keltiradi. NULL -> {} (har kuni).
CREATE OR REPLACE FUNCTION public._validate_schedule(p_schedule JSONB)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_result JSONB := '{}'::jsonb;
  r RECORD;
BEGIN
  IF p_schedule IS NULL OR p_schedule = 'null'::jsonb THEN
    RETURN '{}'::jsonb;
  END IF;
  IF jsonb_typeof(p_schedule) <> 'object' THEN
    RAISE EXCEPTION 'Hafta jadvali noto''g''ri' USING ERRCODE = '22023';
  END IF;
  FOR r IN SELECT key, value FROM jsonb_each_text(p_schedule) LOOP
    IF r.key NOT IN ('0', '1', '2', '3', '4', '5', '6') THEN
      RAISE EXCEPTION 'Hafta kuni noto''g''ri' USING ERRCODE = '22023';
    END IF;
    v_result := v_result || jsonb_build_object(r.key, public._validate_time(r.value));
  END LOOP;
  RETURN v_result;
END;
$$;

-- Shu sana uchun jadvaldagi soat (alohida kun o'zgartirishlarisiz). Dars yo'q kun bo'lsa NULL.
CREATE OR REPLACE FUNCTION public._lesson_scheduled_time(p_lesson public.lessons, p_date DATE)
RETURNS TEXT
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_lesson.once_date IS NOT NULL THEN
      CASE WHEN p_date = p_lesson.once_date THEN p_lesson.default_time ELSE NULL END
    WHEN p_lesson.weekly_schedule IS NULL OR p_lesson.weekly_schedule = '{}'::jsonb THEN p_lesson.default_time
    ELSE p_lesson.weekly_schedule ->> extract(dow FROM p_date)::int::text
  END;
$$;

-- Davomat uchun amaldagi dars soati. Dars yo'q kun bo'lsa NULL.
-- Dars paytida davomat saqlangan bo'lsa, o'sha paytdagi soat qoladi: keyin jadvalni surib, davomatni qayta ochib bo'lmaydi.
CREATE OR REPLACE FUNCTION public._attendance_time(p_lesson public.lessons, p_date DATE)
RETURNS TEXT
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT s.lesson_time FROM public.attendance_sessions s
     WHERE s.lesson_id = p_lesson.id AND s.att_date = p_date
       AND s.updated_at >= (p_date + s.lesson_time::time) AT TIME ZONE 'Asia/Tashkent'),
    (SELECT o.lesson_time FROM public.lesson_time_overrides o
     WHERE o.lesson_id = p_lesson.id AND o.att_date = p_date),
    public._lesson_scheduled_time(p_lesson, p_date)
  );
$$;

-- Davomat dars boshlanganidan 40 daqiqa o'tgach yopiladi (app.js dagi ATTENDANCE_WINDOW_MIN bilan bir xil bo'lsin)
CREATE OR REPLACE FUNCTION public._attendance_deadline(p_date DATE, p_time TEXT)
RETURNS TIMESTAMPTZ
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT (p_date + p_time::time) AT TIME ZONE 'Asia/Tashkent' + INTERVAL '40 minutes';
$$;

-- Dars turini tekshiradi. Bo'sh bo'lsa p_default qaytadi.
CREATE OR REPLACE FUNCTION public._validate_lesson_type(p_type TEXT, p_default TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_type TEXT := COALESCE(NULLIF(trim(p_type), ''), p_default);
BEGIN
  IF v_type NOT IN ('lecture', 'seminar') THEN
    RAISE EXCEPTION 'Dars turi noto''g''ri' USING ERRCODE = '22023';
  END IF;
  RETURN v_type;
END;
$$;

-- Dars jadvalini tayyorlash: bir martalik (sana + soat) yoki haftalik (kunlar + soatlar).
-- Natija: weekly_schedule, once_date, default_time.
CREATE OR REPLACE FUNCTION public._prepare_schedule(p_weekly_schedule JSONB, p_time TEXT, p_once_date DATE)
RETURNS TABLE (weekly_schedule JSONB, once_date DATE, default_time TEXT)
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
BEGIN
  IF p_once_date IS NOT NULL THEN
    RETURN QUERY SELECT '{}'::jsonb, p_once_date, public._validate_time(p_time);
  ELSE
    weekly_schedule := public._validate_schedule(p_weekly_schedule);
    IF weekly_schedule = '{}'::jsonb THEN
      RAISE EXCEPTION 'Kamida bitta dars kunini tanlang' USING ERRCODE = '22023';
    END IF;
    RETURN QUERY SELECT weekly_schedule, NULL::date, public._schedule_first_time(weekly_schedule);
  END IF;
END;
$$;

-- Jadvaldagi birinchi soat (hafta kunlari bo'yicha) — default_time uchun
CREATE OR REPLACE FUNCTION public._schedule_first_time(p_schedule JSONB)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT value FROM jsonb_each_text(COALESCE(p_schedule, '{}'::jsonb))
  ORDER BY CASE key WHEN '0' THEN 7 ELSE key::int END
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public._validate_password(p_password TEXT)
RETURNS VOID
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
BEGIN
  IF p_password IS NULL OR length(p_password) < 6 THEN
    RAISE EXCEPTION 'Parol kamida 6 ta belgidan iborat bo''lishi kerak' USING ERRCODE = '22023';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public._user_json(p_user public.app_users)
RETURNS JSONB
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'id', p_user.id,
    'role', p_user.role,
    'fullName', p_user.full_name,
    'login', p_user.login,
    'groupId', p_user.group_id,
    'mustChangePassword', p_user.must_change_password,
    'canManageGroups', (p_user.role = 'teacher' AND p_user.can_manage_groups)
  );
$$;

-- Ustoz guruhlarni boshqarish ruxsatiga egami?
CREATE OR REPLACE FUNCTION public._require_group_manager(p_token TEXT)
RETURNS public.app_users
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user public.app_users;
BEGIN
  v_user := public._require_role(p_token, 'teacher');
  IF NOT v_user.can_manage_groups THEN
    RAISE EXCEPTION 'Sizda guruhlarni boshqarish ruxsati yo''q. Admin bilan bog''laning.' USING ERRCODE = '42501';
  END IF;
  RETURN v_user;
END;
$$;

-- Ustoz shu guruhda dars beradimi?
CREATE OR REPLACE FUNCTION public._teacher_has_group(p_teacher_id TEXT, p_group_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.lessons WHERE teacher_id = p_teacher_id AND group_id = p_group_id);
$$;

-- Login formati va bandligini tekshirish (p_exclude_id — tahrirlanayotgan foydalanuvchi)
CREATE OR REPLACE FUNCTION public._check_login(p_login TEXT, p_exclude_id TEXT)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
BEGIN
  IF trim(COALESCE(p_login, '')) !~ '^[A-Za-z0-9._-]{3,40}$' THEN
    RAISE EXCEPTION 'Login 3–40 ta lotin harf, raqam, nuqta, chiziqchadan iborat bo''lishi kerak' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.app_users
    WHERE lower(login) = lower(trim(p_login)) AND id IS DISTINCT FROM p_exclude_id
  ) THEN
    RAISE EXCEPTION 'Bu login band. Boshqa login tanlang.' USING ERRCODE = '23505';
  END IF;
  RETURN trim(p_login);
END;
$$;

-- Guruh nomini tekshirish (p_exclude_id — tahrirlanayotgan guruh)
CREATE OR REPLACE FUNCTION public._check_group_name(p_name TEXT, p_exclude_id TEXT)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
BEGIN
  IF length(trim(COALESCE(p_name, ''))) = 0 THEN
    RAISE EXCEPTION 'Guruh nomi kiritilmagan' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.groups
    WHERE lower(name) = lower(trim(p_name)) AND id IS DISTINCT FROM p_exclude_id
  ) THEN
    RAISE EXCEPTION 'Bunday nomli guruh allaqachon mavjud' USING ERRCODE = '23505';
  END IF;
  RETURN trim(p_name);
END;
$$;

-- Saqlash funksiyalari endi JSONB (yangilangan ma'lumot) qaytaradi. Qaytaradigan turini
-- o'zgartirish uchun eski versiyalarni o'chirib qayta yaratamiz (ruxsatlar pastda qayta beriladi).
DROP FUNCTION IF EXISTS public.rpc_teacher_set_default_time(TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.rpc_teacher_set_day_time(TEXT, TEXT, DATE, TEXT);
DROP FUNCTION IF EXISTS public.rpc_teacher_save_attendance(TEXT, TEXT, DATE, TEXT, JSONB);
DROP FUNCTION IF EXISTS public.rpc_admin_create_user(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.rpc_admin_update_user(TEXT, TEXT, TEXT, TEXT, TEXT); -- eski versiya (ruxsat parametrisiz)
DROP FUNCTION IF EXISTS public.rpc_admin_change_password(TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.rpc_admin_delete_user(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.rpc_admin_create_group(TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.rpc_admin_delete_group(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.rpc_admin_update_threshold(TEXT, INTEGER);
DROP FUNCTION IF EXISTS public.rpc_admin_create_lesson(TEXT, TEXT, TEXT, TEXT, TEXT); -- eski versiya (haftalik jadvalsiz)
DROP FUNCTION IF EXISTS public.rpc_admin_update_lesson(TEXT, TEXT, TEXT, TEXT, DATE, TEXT); -- eski versiya
DROP FUNCTION IF EXISTS public.rpc_teacher_create_group(TEXT, TEXT, TEXT, TEXT, TEXT); -- eski versiya
DROP FUNCTION IF EXISTS public.rpc_admin_create_lesson(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB); -- bir martalik darssiz versiya
DROP FUNCTION IF EXISTS public.rpc_admin_update_lesson(TEXT, TEXT, TEXT, TEXT, DATE, TEXT, JSONB);
DROP FUNCTION IF EXISTS public.rpc_teacher_create_group(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB);
DROP FUNCTION IF EXISTS public.rpc_teacher_set_schedule(TEXT, TEXT, JSONB);
DROP FUNCTION IF EXISTS public.rpc_admin_delete_lesson(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.rpc_admin_create_lesson(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, DATE); -- dars turisiz versiya
DROP FUNCTION IF EXISTS public.rpc_admin_update_lesson(TEXT, TEXT, TEXT, TEXT, DATE, TEXT, JSONB, DATE);
DROP FUNCTION IF EXISTS public.rpc_teacher_create_group(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, DATE);

-- 4. Kirish / Chiqish / O'z parolini almashtirish
-- Xato holatda exception emas, {error: ...} qaytariladi — aks holda urinish yozuvi ham bekor bo'lib ketadi.
CREATE OR REPLACE FUNCTION public.rpc_login(p_login TEXT, p_password TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_login TEXT := lower(trim(COALESCE(p_login, '')));
  v_user public.app_users;
  v_token TEXT;
  v_fails INTEGER;
BEGIN
  DELETE FROM public.login_attempts WHERE attempted_at < NOW() - INTERVAL '1 day';

  SELECT count(*) INTO v_fails
  FROM public.login_attempts
  WHERE login = v_login AND attempted_at > NOW() - INTERVAL '15 minutes';

  IF v_fails >= 5 THEN
    RETURN jsonb_build_object('error', 'Juda ko''p noto''g''ri urinish. 15 daqiqadan so''ng qayta urinib ko''ring.');
  END IF;

  SELECT * INTO v_user FROM public.app_users WHERE lower(login) = v_login;

  IF NOT FOUND OR v_user.password_hash <> crypt(COALESCE(p_password, ''), v_user.password_hash) THEN
    INSERT INTO public.login_attempts (login) VALUES (v_login);
    RETURN jsonb_build_object('error', 'Login yoki parol noto''g''ri.');
  END IF;

  DELETE FROM public.login_attempts WHERE login = v_login;
  DELETE FROM public.app_sessions WHERE expires_at < NOW();

  v_token := encode(gen_random_bytes(32), 'hex');
  INSERT INTO public.app_sessions (token, user_id, expires_at)
  VALUES (v_token, v_user.id, NOW() + INTERVAL '30 days');

  RETURN jsonb_build_object('token', v_token, 'user', public._user_json(v_user));
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_logout(p_token TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  DELETE FROM public.app_sessions WHERE token = p_token;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_change_own_password(
  p_token TEXT,
  p_old_password TEXT,
  p_new_password TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
BEGIN
  v_caller := public._require_session_user(p_token);

  IF v_caller.password_hash <> crypt(COALESCE(p_old_password, ''), v_caller.password_hash) THEN
    RAISE EXCEPTION 'Joriy parol noto''g''ri' USING ERRCODE = '22023';
  END IF;

  PERFORM public._validate_password(p_new_password);

  IF p_new_password = p_old_password THEN
    RAISE EXCEPTION 'Yangi parol eskisidan farq qilishi kerak' USING ERRCODE = '22023';
  END IF;

  UPDATE public.app_users
  SET password_hash = crypt(p_new_password, gen_salt('bf')),
      must_change_password = FALSE
  WHERE id = v_caller.id;

  -- Boshqa qurilmalardagi sessiyalarni yopish (joriy sessiya qoladi)
  DELETE FROM public.app_sessions WHERE user_id = v_caller.id AND token <> p_token;
END;
$$;

-- 5. Rol bo'yicha barcha kerakli ma'lumotlarni olish
CREATE OR REPLACE FUNCTION public.rpc_get_bootstrap(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
  v_threshold INTEGER;
  v_groups JSONB := '[]'::jsonb;
  v_users JSONB := '[]'::jsonb;
  v_lessons JSONB := '[]'::jsonb;
  v_attendance JSONB := '{}'::jsonb;
  v_assignments JSONB := '[]'::jsonb;
  v_requests JSONB := '[]'::jsonb;
BEGIN
  v_caller := public._require_session_user(p_token);

  SELECT absence_threshold_percent INTO v_threshold FROM public.app_settings WHERE id = 1;
  v_threshold := COALESCE(v_threshold, 20);

  -- Parolni almashtirmaguncha hech qanday ma'lumot berilmaydi
  IF v_caller.must_change_password THEN
    NULL;

  ELSIF v_caller.role = 'admin' THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', g.id, 'name', g.name, 'description', g.description
    ) ORDER BY g.name), '[]'::jsonb) INTO v_groups FROM public.groups g;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', u.id, 'role', u.role, 'fullName', u.full_name, 'login', u.login, 'groupId', u.group_id,
      'canManageGroups', (u.role = 'teacher' AND u.can_manage_groups)
    ) ORDER BY u.role, u.full_name), '[]'::jsonb) INTO v_users FROM public.app_users u;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', l.id,
      'subject', l.subject,
      'lessonType', l.lesson_type,
      'groupId', l.group_id,
      'teacherId', l.teacher_id,
      'defaultTime', l.default_time,
      'weeklySchedule', l.weekly_schedule,
      'onceDate', to_char(l.once_date, 'YYYY-MM-DD'),
      'timeOverrides', COALESCE((
        SELECT jsonb_object_agg(to_char(o.att_date, 'YYYY-MM-DD'), o.lesson_time)
        FROM public.lesson_time_overrides o WHERE o.lesson_id = l.id
      ), '{}'::jsonb)
    ) ORDER BY l.subject), '[]'::jsonb) INTO v_lessons FROM public.lessons l;

    SELECT COALESCE(jsonb_object_agg(s.id, jsonb_build_object(
      'lessonId', s.lesson_id,
      'date', to_char(s.att_date, 'YYYY-MM-DD'),
      'time', s.lesson_time,
      'teacherId', s.teacher_id,
      'updatedAt', s.updated_at,
      'records', COALESCE((
        SELECT jsonb_object_agg(r.student_id, r.status)
        FROM public.attendance_records r WHERE r.session_id = s.id
      ), '{}'::jsonb)
    )), '{}'::jsonb) INTO v_attendance FROM public.attendance_sessions s;

  ELSIF v_caller.role = 'teacher' THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', g.id, 'name', g.name, 'description', g.description
    ) ORDER BY g.name), '[]'::jsonb) INTO v_groups
    FROM public.groups g
    WHERE g.id IN (SELECT DISTINCT l.group_id FROM public.lessons l WHERE l.teacher_id = v_caller.id);

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', u.id, 'role', u.role, 'fullName', u.full_name, 'login', u.login, 'groupId', u.group_id
    ) ORDER BY u.full_name), '[]'::jsonb) INTO v_users
    FROM public.app_users u
    WHERE u.id = v_caller.id
       OR (u.role = 'student' AND u.group_id IN (SELECT DISTINCT l.group_id FROM public.lessons l WHERE l.teacher_id = v_caller.id))
       -- Guruh boshqarish ruxsati bo'lsa, hech qaysi guruhda bo'lmagan talabalarni ham ko'radi (o'z guruhiga qo'shish uchun)
       OR (v_caller.can_manage_groups AND u.role = 'student' AND u.group_id IS NULL);

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', l.id,
      'subject', l.subject,
      'lessonType', l.lesson_type,
      'groupId', l.group_id,
      'teacherId', l.teacher_id,
      'defaultTime', l.default_time,
      'weeklySchedule', l.weekly_schedule,
      'onceDate', to_char(l.once_date, 'YYYY-MM-DD'),
      'timeOverrides', COALESCE((
        SELECT jsonb_object_agg(to_char(o.att_date, 'YYYY-MM-DD'), o.lesson_time)
        FROM public.lesson_time_overrides o WHERE o.lesson_id = l.id
      ), '{}'::jsonb)
    ) ORDER BY l.subject), '[]'::jsonb) INTO v_lessons
    FROM public.lessons l
    WHERE l.teacher_id = v_caller.id;

    SELECT COALESCE(jsonb_object_agg(s.id, jsonb_build_object(
      'lessonId', s.lesson_id,
      'date', to_char(s.att_date, 'YYYY-MM-DD'),
      'time', s.lesson_time,
      'teacherId', s.teacher_id,
      'updatedAt', s.updated_at,
      'records', COALESCE((
        SELECT jsonb_object_agg(r.student_id, r.status)
        FROM public.attendance_records r WHERE r.session_id = s.id
      ), '{}'::jsonb)
    )), '{}'::jsonb) INTO v_attendance
    FROM public.attendance_sessions s
    JOIN public.lessons l ON l.id = s.lesson_id
    WHERE l.teacher_id = v_caller.id;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', a.id, 'groupId', a.group_id, 'teacherId', a.teacher_id, 'title', a.title,
      'description', a.description, 'dueDate', to_char(a.due_date, 'YYYY-MM-DD'),
      'results', COALESCE((
        SELECT jsonb_object_agg(r.student_id, r.status)
        FROM public.assignment_results r WHERE r.assignment_id = a.id
      ), '{}'::jsonb)
    ) ORDER BY a.due_date DESC, a.created_at DESC), '[]'::jsonb) INTO v_assignments
    FROM public.assignments a
    WHERE a.teacher_id = v_caller.id;

  ELSE
    -- Talaba: faqat o'z guruhi, o'z ustozlari, o'z darslari va o'z davomati
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', g.id, 'name', g.name, 'description', g.description
    )), '[]'::jsonb) INTO v_groups
    FROM public.groups g WHERE g.id = v_caller.group_id;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', u.id, 'role', u.role, 'fullName', u.full_name, 'login', u.login, 'groupId', u.group_id
    )), '[]'::jsonb) INTO v_users
    FROM public.app_users u
    WHERE u.id = v_caller.id
       OR u.id IN (SELECT DISTINCT l.teacher_id FROM public.lessons l WHERE l.group_id = v_caller.group_id);

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', l.id,
      'subject', l.subject,
      'lessonType', l.lesson_type,
      'groupId', l.group_id,
      'teacherId', l.teacher_id,
      'defaultTime', l.default_time,
      'weeklySchedule', l.weekly_schedule,
      'onceDate', to_char(l.once_date, 'YYYY-MM-DD'),
      'timeOverrides', COALESCE((
        SELECT jsonb_object_agg(to_char(o.att_date, 'YYYY-MM-DD'), o.lesson_time)
        FROM public.lesson_time_overrides o WHERE o.lesson_id = l.id
      ), '{}'::jsonb)
    ) ORDER BY l.subject), '[]'::jsonb) INTO v_lessons
    FROM public.lessons l
    WHERE l.group_id = v_caller.group_id;

    SELECT COALESCE(jsonb_object_agg(s.id, jsonb_build_object(
      'lessonId', s.lesson_id,
      'date', to_char(s.att_date, 'YYYY-MM-DD'),
      'time', s.lesson_time,
      'teacherId', s.teacher_id,
      'updatedAt', s.updated_at,
      'records', jsonb_build_object(v_caller.id, r.status)
    )), '{}'::jsonb) INTO v_attendance
    FROM public.attendance_sessions s
    JOIN public.attendance_records r ON r.session_id = s.id AND r.student_id = v_caller.id
    JOIN public.lessons l ON l.id = s.lesson_id AND l.group_id = v_caller.group_id;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', a.id, 'groupId', a.group_id, 'teacherId', a.teacher_id, 'title', a.title,
      'description', a.description, 'dueDate', to_char(a.due_date, 'YYYY-MM-DD'),
      'results', CASE WHEN r.status IS NULL THEN '{}'::jsonb ELSE jsonb_build_object(v_caller.id, r.status) END
    ) ORDER BY a.due_date DESC, a.created_at DESC), '[]'::jsonb) INTO v_assignments
    FROM public.assignments a
    LEFT JOIN public.assignment_results r ON r.assignment_id = a.id AND r.student_id = v_caller.id
    WHERE a.group_id = v_caller.group_id;
  END IF;

  -- Talabalarning "Keldim" / "Kira olmayman" belgilari: admin hammasini, ustoz o'z darslarinikini, talaba faqat o'zinikini ko'radi
  IF NOT v_caller.must_change_password THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'lessonId', q.lesson_id, 'date', to_char(q.att_date, 'YYYY-MM-DD'), 'studentId', q.student_id,
      'kind', q.kind, 'reason', q.reason, 'createdAt', q.created_at
    )), '[]'::jsonb) INTO v_requests
    FROM public.attendance_requests q
    JOIN public.lessons l ON l.id = q.lesson_id
    WHERE v_caller.role = 'admin'
       OR (v_caller.role = 'teacher' AND l.teacher_id = v_caller.id)
       OR (v_caller.role = 'student' AND q.student_id = v_caller.id);
  END IF;

  RETURN jsonb_build_object(
    'currentUser', public._user_json(v_caller),
    'settings', jsonb_build_object('absenceThresholdPercent', v_threshold),
    'groups', v_groups,
    'users', v_users,
    'lessons', v_lessons,
    'attendance', v_attendance,
    'assignments', v_assignments,
    'requests', v_requests
  );
END;
$$;

-- 6. Ustoz RPC funksiyalari
CREATE OR REPLACE FUNCTION public.rpc_teacher_set_default_time(
  p_token TEXT,
  p_lesson_id TEXT,
  p_time TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
BEGIN
  v_caller := public._require_role(p_token, 'teacher');

  UPDATE public.lessons
  SET default_time = public._validate_time(p_time)
  WHERE id = p_lesson_id AND teacher_id = v_caller.id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dars topilmadi yoki sizga tegishli emas' USING ERRCODE = '42501';
  END IF;
  -- Yangilangan ma'lumotlarni darhol qaytarish (sayt qayta so'rov yubormaydi)
  RETURN public.rpc_get_bootstrap(p_token);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_teacher_set_day_time(
  p_token TEXT,
  p_lesson_id TEXT,
  p_date DATE,
  p_time TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
BEGIN
  v_caller := public._require_role(p_token, 'teacher');

  IF NOT EXISTS (SELECT 1 FROM public.lessons WHERE id = p_lesson_id AND teacher_id = v_caller.id) THEN
    RAISE EXCEPTION 'Dars topilmadi yoki sizga tegishli emas' USING ERRCODE = '42501';
  END IF;

  IF p_date IS NULL THEN
    RAISE EXCEPTION 'Sana ko''rsatilmagan' USING ERRCODE = '22023';
  END IF;

  IF p_time IS NULL OR length(trim(p_time)) = 0 THEN
    DELETE FROM public.lesson_time_overrides WHERE lesson_id = p_lesson_id AND att_date = p_date;
  ELSE
    INSERT INTO public.lesson_time_overrides (lesson_id, att_date, lesson_time)
    VALUES (p_lesson_id, p_date, public._validate_time(p_time))
    ON CONFLICT (lesson_id, att_date) DO UPDATE SET lesson_time = EXCLUDED.lesson_time;
  END IF;
  -- Yangilangan ma'lumotlarni darhol qaytarish (sayt qayta so'rov yubormaydi)
  RETURN public.rpc_get_bootstrap(p_token);
END;
$$;

-- Davomatni yozish (ruxsat va muddat chaqiruvchi funksiyada tekshiriladi)
CREATE OR REPLACE FUNCTION public._store_attendance(p_lesson public.lessons, p_date DATE, p_time TEXT, p_records JSONB)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_session_id TEXT := p_lesson.id || '__' || to_char(p_date, 'YYYY-MM-DD');
BEGIN
  INSERT INTO public.attendance_sessions (id, lesson_id, att_date, lesson_time, teacher_id, updated_at)
  VALUES (v_session_id, p_lesson.id, p_date, p_time, p_lesson.teacher_id, NOW())
  ON CONFLICT (lesson_id, att_date) DO UPDATE
    SET lesson_time = EXCLUDED.lesson_time,
        teacher_id = EXCLUDED.teacher_id,
        updated_at = NOW();

  INSERT INTO public.attendance_records (session_id, student_id, status)
  SELECT v_session_id, r.key, r.value
  FROM jsonb_each_text(p_records) AS r
  JOIN public.app_users u ON u.id = r.key AND u.role = 'student' AND u.group_id = p_lesson.group_id
  WHERE r.value IN ('Keldi', 'Kelmadi', 'Sababli')
  ON CONFLICT (session_id, student_id) DO UPDATE SET status = EXCLUDED.status;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_teacher_save_attendance(
  p_token TEXT,
  p_lesson_id TEXT,
  p_date DATE,
  p_time TEXT,
  p_records JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
  v_lesson public.lessons;
  v_time TEXT;
BEGIN
  v_caller := public._require_role(p_token, 'teacher');

  SELECT * INTO v_lesson FROM public.lessons WHERE id = p_lesson_id AND teacher_id = v_caller.id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dars topilmadi yoki sizga tegishli emas' USING ERRCODE = '42501';
  END IF;

  IF p_date IS NULL THEN
    RAISE EXCEPTION 'Sana ko''rsatilmagan' USING ERRCODE = '22023';
  END IF;

  IF p_records IS NULL OR jsonb_typeof(p_records) <> 'object' THEN
    RAISE EXCEPTION 'Davomat ma''lumotlari noto''g''ri' USING ERRCODE = '22023';
  END IF;

  -- Soat faqat jadvaldan olinadi (p_time eski sahifalar bilan moslik uchun qoldirilgan, hisobga olinmaydi)
  v_time := public._attendance_time(v_lesson, p_date);
  IF v_time IS NULL THEN
    RAISE EXCEPTION 'Bu kuni jadvalda dars yo''q. Avval dars jadvaliga qo''shing.' USING ERRCODE = '22023';
  END IF;
  IF NOW() > public._attendance_deadline(p_date, v_time) THEN
    RAISE EXCEPTION 'Davomat yopilgan: u faqat dars boshlanganidan keyin 40 daqiqa ichida belgilanadi.' USING ERRCODE = '22023';
  END IF;

  PERFORM public._store_attendance(v_lesson, p_date, v_time, p_records);
  -- Yangilangan ma'lumotlarni darhol qaytarish (sayt qayta so'rov yubormaydi)
  RETURN public.rpc_get_bootstrap(p_token);
END;
$$;

-- 6b. Ustozning guruhlarni boshqarish funksiyalari (faqat admin ruxsat bergan ustozlar uchun)
-- Yangi guruh ochish: guruh + shu ustozning shu guruhdagi darsi birga yaratiladi
CREATE OR REPLACE FUNCTION public.rpc_teacher_create_group(
  p_token TEXT,
  p_name TEXT,
  p_description TEXT,
  p_subject TEXT,
  p_time TEXT,
  p_weekly_schedule JSONB,
  p_once_date DATE,
  p_lesson_type TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
  v_group_id TEXT;
  v_name TEXT;
  v_s RECORD;
BEGIN
  v_caller := public._require_group_manager(p_token);
  v_name := public._check_group_name(p_name, NULL);

  IF length(trim(COALESCE(p_subject, ''))) = 0 THEN
    RAISE EXCEPTION 'Fan nomi kiritilmagan' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_s FROM public._prepare_schedule(p_weekly_schedule, p_time, p_once_date);

  v_group_id := 'grp_' || encode(gen_random_bytes(6), 'hex');
  INSERT INTO public.groups (id, name, description)
  VALUES (v_group_id, v_name, COALESCE(trim(p_description), ''));

  INSERT INTO public.lessons (id, subject, group_id, teacher_id, default_time, weekly_schedule, once_date, lesson_type)
  VALUES ('les_' || encode(gen_random_bytes(6), 'hex'), trim(p_subject), v_group_id, v_caller.id,
          v_s.default_time, v_s.weekly_schedule, v_s.once_date, public._validate_lesson_type(p_lesson_type, 'lecture'));

  RETURN public.rpc_get_bootstrap(p_token);
END;
$$;

-- Ustoz o'z darsining jadvalini o'zi belgilaydi: haftalik (kunlar va soatlar) yoki bir martalik (sana va soat)
CREATE OR REPLACE FUNCTION public.rpc_teacher_set_schedule(
  p_token TEXT,
  p_lesson_id TEXT,
  p_weekly_schedule JSONB,
  p_time TEXT,
  p_once_date DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
  v_s RECORD;
BEGIN
  v_caller := public._require_role(p_token, 'teacher');
  SELECT * INTO v_s FROM public._prepare_schedule(p_weekly_schedule, p_time, p_once_date);

  UPDATE public.lessons
  SET weekly_schedule = v_s.weekly_schedule,
      once_date = v_s.once_date,
      default_time = v_s.default_time
  WHERE id = p_lesson_id AND teacher_id = v_caller.id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dars topilmadi yoki sizga tegishli emas' USING ERRCODE = '42501';
  END IF;

  RETURN public.rpc_get_bootstrap(p_token);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_teacher_update_group(
  p_token TEXT,
  p_group_id TEXT,
  p_name TEXT,
  p_description TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
BEGIN
  v_caller := public._require_group_manager(p_token);
  IF NOT public._teacher_has_group(v_caller.id, p_group_id) THEN
    RAISE EXCEPTION 'Bu guruh sizga biriktirilmagan' USING ERRCODE = '42501';
  END IF;

  UPDATE public.groups
  SET name = public._check_group_name(p_name, p_group_id),
      description = COALESCE(trim(p_description), '')
  WHERE id = p_group_id;

  RETURN public.rpc_get_bootstrap(p_token);
END;
$$;

-- Ustoz o'z guruhiga yangi talaba qo'shadi (talaba birinchi kirishda parolini almashtiradi)
CREATE OR REPLACE FUNCTION public.rpc_teacher_add_student(
  p_token TEXT,
  p_group_id TEXT,
  p_full_name TEXT,
  p_login TEXT,
  p_password TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
  v_login TEXT;
BEGIN
  v_caller := public._require_group_manager(p_token);
  IF NOT public._teacher_has_group(v_caller.id, p_group_id) THEN
    RAISE EXCEPTION 'Bu guruh sizga biriktirilmagan' USING ERRCODE = '42501';
  END IF;
  IF length(trim(COALESCE(p_full_name, ''))) = 0 THEN
    RAISE EXCEPTION 'F.I.Sh. kiritilmagan' USING ERRCODE = '22023';
  END IF;
  v_login := public._check_login(p_login, NULL);
  PERFORM public._validate_password(p_password);

  INSERT INTO public.app_users (id, role, full_name, login, password_hash, group_id, must_change_password)
  VALUES (
    'usr_' || encode(gen_random_bytes(6), 'hex'),
    'student',
    trim(p_full_name),
    v_login,
    crypt(p_password, gen_salt('bf')),
    p_group_id,
    TRUE
  );

  RETURN public.rpc_get_bootstrap(p_token);
END;
$$;

-- Talabani o'z guruhiga qo'shish, o'z guruhlari orasida ko'chirish yoki guruhdan chiqarish (p_group_id = NULL).
-- Talaba o'chirilmaydi, davomat tarixi saqlanadi.
CREATE OR REPLACE FUNCTION public.rpc_teacher_set_student_group(
  p_token TEXT,
  p_student_id TEXT,
  p_group_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
  v_student public.app_users;
BEGIN
  v_caller := public._require_group_manager(p_token);

  SELECT * INTO v_student FROM public.app_users WHERE id = p_student_id AND role = 'student';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Talaba topilmadi' USING ERRCODE = '22023';
  END IF;

  -- Ustoz faqat guruhsiz yoki o'z guruhidagi talabani boshqara oladi
  IF v_student.group_id IS NOT NULL AND NOT public._teacher_has_group(v_caller.id, v_student.group_id) THEN
    RAISE EXCEPTION 'Bu talaba boshqa ustozning guruhida' USING ERRCODE = '42501';
  END IF;

  IF NULLIF(p_group_id, '') IS NOT NULL AND NOT public._teacher_has_group(v_caller.id, p_group_id) THEN
    RAISE EXCEPTION 'Bu guruh sizga biriktirilmagan' USING ERRCODE = '42501';
  END IF;

  UPDATE public.app_users SET group_id = NULLIF(p_group_id, '') WHERE id = p_student_id;

  RETURN public.rpc_get_bootstrap(p_token);
END;
$$;

-- 7. Admin RPC funksiyalari
CREATE OR REPLACE FUNCTION public.rpc_admin_create_user(
  p_token TEXT,
  p_role TEXT,
  p_full_name TEXT,
  p_login TEXT,
  p_password TEXT,
  p_group_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
  v_id TEXT;
BEGIN
  v_caller := public._require_role(p_token, 'admin');

  IF p_role IS NULL OR p_role NOT IN ('admin', 'teacher', 'student') THEN
    RAISE EXCEPTION 'Rol noto''g''ri tanlangan' USING ERRCODE = '22023';
  END IF;
  IF length(trim(COALESCE(p_full_name, ''))) = 0 THEN
    RAISE EXCEPTION 'F.I.Sh. kiritilmagan' USING ERRCODE = '22023';
  END IF;
  IF trim(COALESCE(p_login, '')) !~ '^[A-Za-z0-9._-]{3,40}$' THEN
    RAISE EXCEPTION 'Login 3–40 ta lotin harf, raqam, nuqta, chiziqchadan iborat bo''lishi kerak' USING ERRCODE = '22023';
  END IF;
  PERFORM public._validate_password(p_password);

  IF p_role = 'student' AND NOT EXISTS (SELECT 1 FROM public.groups WHERE id = p_group_id) THEN
    RAISE EXCEPTION 'Talaba uchun mavjud guruhni tanlang' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (SELECT 1 FROM public.app_users WHERE lower(login) = lower(trim(p_login))) THEN
    RAISE EXCEPTION 'Bu login band. Boshqa login tanlang.' USING ERRCODE = '23505';
  END IF;

  v_id := 'usr_' || encode(gen_random_bytes(6), 'hex');
  INSERT INTO public.app_users (id, role, full_name, login, password_hash, group_id, must_change_password)
  VALUES (
    v_id,
    p_role,
    trim(p_full_name),
    trim(p_login),
    crypt(p_password, gen_salt('bf')),
    CASE WHEN p_role = 'student' THEN p_group_id ELSE NULL END,
    TRUE
  );
  -- Yangilangan ma'lumotlarni darhol qaytarish (sayt qayta so'rov yubormaydi)
  RETURN public.rpc_get_bootstrap(p_token);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_change_password(
  p_token TEXT,
  p_user_id TEXT,
  p_new_password TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
BEGIN
  v_caller := public._require_role(p_token, 'admin');
  PERFORM public._validate_password(p_new_password);

  UPDATE public.app_users
  SET password_hash = crypt(p_new_password, gen_salt('bf')),
      -- Admin bergan vaqtinchalik parolni foydalanuvchi o'zi almashtiradi
      must_change_password = (id <> v_caller.id)
  WHERE id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Foydalanuvchi topilmadi' USING ERRCODE = '22023';
  END IF;

  -- Shu foydalanuvchining barcha ochiq sessiyalarini yopish (admin o'z joriy sessiyasini saqlaydi)
  DELETE FROM public.app_sessions WHERE user_id = p_user_id AND token <> p_token;
  DELETE FROM public.login_attempts
  WHERE login = (SELECT lower(login) FROM public.app_users WHERE id = p_user_id);
  -- Yangilangan ma'lumotlarni darhol qaytarish (sayt qayta so'rov yubormaydi)
  RETURN public.rpc_get_bootstrap(p_token);
END;
$$;

-- Foydalanuvchini tahrirlash: ism, login va (talaba uchun) guruh. Rol o'zgarmaydi.
-- Talaba boshqa guruhga o'tkazilganda eski davomat yozuvlari bazada saqlanib qoladi.
CREATE OR REPLACE FUNCTION public.rpc_admin_update_user(
  p_token TEXT,
  p_user_id TEXT,
  p_full_name TEXT,
  p_login TEXT,
  p_group_id TEXT,
  p_can_manage_groups BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
  v_target public.app_users;
BEGIN
  v_caller := public._require_role(p_token, 'admin');

  SELECT * INTO v_target FROM public.app_users WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Foydalanuvchi topilmadi' USING ERRCODE = '22023';
  END IF;

  IF length(trim(COALESCE(p_full_name, ''))) = 0 THEN
    RAISE EXCEPTION 'F.I.Sh. kiritilmagan' USING ERRCODE = '22023';
  END IF;
  IF trim(COALESCE(p_login, '')) !~ '^[A-Za-z0-9._-]{3,40}$' THEN
    RAISE EXCEPTION 'Login 3–40 ta lotin harf, raqam, nuqta, chiziqchadan iborat bo''lishi kerak' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.app_users
    WHERE lower(login) = lower(trim(p_login)) AND id <> p_user_id
  ) THEN
    RAISE EXCEPTION 'Bu login band. Boshqa login tanlang.' USING ERRCODE = '23505';
  END IF;

  IF v_target.role = 'student' AND NOT EXISTS (SELECT 1 FROM public.groups WHERE id = p_group_id) THEN
    RAISE EXCEPTION 'Talaba uchun mavjud guruhni tanlang' USING ERRCODE = '22023';
  END IF;

  UPDATE public.app_users
  SET full_name = trim(p_full_name),
      login = trim(p_login),
      group_id = CASE WHEN role = 'student' THEN p_group_id ELSE NULL END,
      can_manage_groups = CASE WHEN role = 'teacher' THEN COALESCE(p_can_manage_groups, can_manage_groups) ELSE FALSE END
  WHERE id = p_user_id;
  -- Yangilangan ma'lumotlarni darhol qaytarish (sayt qayta so'rov yubormaydi)
  RETURN public.rpc_get_bootstrap(p_token);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_delete_user(
  p_token TEXT,
  p_user_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
BEGIN
  v_caller := public._require_role(p_token, 'admin');

  IF p_user_id = v_caller.id THEN
    RAISE EXCEPTION 'Joriy admin hisobini o''chirib bo''lmaydi' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (SELECT 1 FROM public.lessons WHERE teacher_id = p_user_id) THEN
    RAISE EXCEPTION 'Avval bu ustozga biriktirilgan darslarni boshqa ustozga o''tkazing yoki o''chiring' USING ERRCODE = '23503';
  END IF;

  DELETE FROM public.app_users WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Foydalanuvchi topilmadi' USING ERRCODE = '22023';
  END IF;
  -- Yangilangan ma'lumotlarni darhol qaytarish (sayt qayta so'rov yubormaydi)
  RETURN public.rpc_get_bootstrap(p_token);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_create_group(
  p_token TEXT,
  p_name TEXT,
  p_description TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
  v_id TEXT;
BEGIN
  v_caller := public._require_role(p_token, 'admin');

  IF length(trim(COALESCE(p_name, ''))) = 0 THEN
    RAISE EXCEPTION 'Guruh nomi kiritilmagan' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (SELECT 1 FROM public.groups WHERE lower(name) = lower(trim(p_name))) THEN
    RAISE EXCEPTION 'Bunday nomli guruh allaqachon mavjud' USING ERRCODE = '23505';
  END IF;

  v_id := 'grp_' || encode(gen_random_bytes(6), 'hex');
  INSERT INTO public.groups (id, name, description)
  VALUES (v_id, trim(p_name), COALESCE(trim(p_description), ''));
  -- Yangilangan ma'lumotlarni darhol qaytarish (sayt qayta so'rov yubormaydi)
  RETURN public.rpc_get_bootstrap(p_token);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_update_group(
  p_token TEXT,
  p_group_id TEXT,
  p_name TEXT,
  p_description TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
BEGIN
  v_caller := public._require_role(p_token, 'admin');

  UPDATE public.groups
  SET name = public._check_group_name(p_name, p_group_id),
      description = COALESCE(trim(p_description), '')
  WHERE id = p_group_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Guruh topilmadi' USING ERRCODE = '22023';
  END IF;

  RETURN public.rpc_get_bootstrap(p_token);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_delete_group(
  p_token TEXT,
  p_group_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
BEGIN
  v_caller := public._require_role(p_token, 'admin');

  IF EXISTS (SELECT 1 FROM public.app_users WHERE role = 'student' AND group_id = p_group_id)
     OR EXISTS (SELECT 1 FROM public.lessons WHERE group_id = p_group_id) THEN
    RAISE EXCEPTION 'Avval bu guruhdagi talabalar va darslarni o''chiring' USING ERRCODE = '23503';
  END IF;

  DELETE FROM public.groups WHERE id = p_group_id;
  -- Yangilangan ma'lumotlarni darhol qaytarish (sayt qayta so'rov yubormaydi)
  RETURN public.rpc_get_bootstrap(p_token);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_update_threshold(
  p_token TEXT,
  p_threshold INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
BEGIN
  v_caller := public._require_role(p_token, 'admin');

  IF p_threshold IS NULL OR p_threshold < 1 OR p_threshold > 100 THEN
    RAISE EXCEPTION 'Chegara 1 dan 100 gacha bo''lishi kerak' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.app_settings (id, absence_threshold_percent)
  VALUES (1, p_threshold)
  ON CONFLICT (id) DO UPDATE SET absence_threshold_percent = EXCLUDED.absence_threshold_percent;
  -- Yangilangan ma'lumotlarni darhol qaytarish (sayt qayta so'rov yubormaydi)
  RETURN public.rpc_get_bootstrap(p_token);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_create_lesson(
  p_token TEXT,
  p_subject TEXT,
  p_group_id TEXT,
  p_teacher_id TEXT,
  p_default_time TEXT,
  p_weekly_schedule JSONB,
  p_once_date DATE,
  p_lesson_type TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
  v_id TEXT;
  v_s RECORD;
BEGIN
  v_caller := public._require_role(p_token, 'admin');

  IF length(trim(COALESCE(p_subject, ''))) = 0 THEN
    RAISE EXCEPTION 'Fan nomi kiritilmagan' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.groups WHERE id = p_group_id) THEN
    RAISE EXCEPTION 'Guruh topilmadi' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.app_users WHERE id = p_teacher_id AND role = 'teacher') THEN
    RAISE EXCEPTION 'Tanlangan foydalanuvchi ustoz emas' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_s FROM public._prepare_schedule(p_weekly_schedule, p_default_time, p_once_date);

  v_id := 'les_' || encode(gen_random_bytes(6), 'hex');
  INSERT INTO public.lessons (id, subject, group_id, teacher_id, default_time, weekly_schedule, once_date, lesson_type)
  VALUES (v_id, trim(p_subject), p_group_id, p_teacher_id, v_s.default_time, v_s.weekly_schedule, v_s.once_date,
          public._validate_lesson_type(p_lesson_type, 'lecture'));
  -- Yangilangan ma'lumotlarni darhol qaytarish (sayt qayta so'rov yubormaydi)
  RETURN public.rpc_get_bootstrap(p_token);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_update_lesson(
  p_token TEXT,
  p_lesson_id TEXT,
  p_teacher_id TEXT,
  p_default_time TEXT,
  p_custom_date DATE,
  p_custom_time TEXT,
  p_weekly_schedule JSONB,
  p_once_date DATE,
  p_lesson_type TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
  v_lesson public.lessons;
  v_teacher_id TEXT;
  v_default_time TEXT;
  v_schedule JSONB;
  v_once DATE;
  v_s RECORD;
BEGIN
  v_caller := public._require_role(p_token, 'admin');

  SELECT * INTO v_lesson FROM public.lessons WHERE id = p_lesson_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dars topilmadi' USING ERRCODE = '22023';
  END IF;

  v_teacher_id := COALESCE(NULLIF(p_teacher_id, ''), v_lesson.teacher_id);
  IF NOT EXISTS (SELECT 1 FROM public.app_users WHERE id = v_teacher_id AND role = 'teacher') THEN
    RAISE EXCEPTION 'Tanlangan foydalanuvchi ustoz emas' USING ERRCODE = '22023';
  END IF;

  IF p_weekly_schedule IS NULL AND p_once_date IS NULL THEN
    -- Jadval o'zgarmaydi
    v_schedule := v_lesson.weekly_schedule;
    v_once := v_lesson.once_date;
    IF NULLIF(trim(COALESCE(p_default_time, '')), '') IS NULL THEN
      v_default_time := v_lesson.default_time;
    ELSE
      v_default_time := public._validate_time(p_default_time);
    END IF;
  ELSE
    SELECT * INTO v_s FROM public._prepare_schedule(p_weekly_schedule, p_default_time, p_once_date);
    v_schedule := v_s.weekly_schedule;
    v_once := v_s.once_date;
    v_default_time := v_s.default_time;
  END IF;

  UPDATE public.lessons
  SET teacher_id = v_teacher_id,
      default_time = v_default_time,
      weekly_schedule = v_schedule,
      once_date = v_once,
      lesson_type = public._validate_lesson_type(p_lesson_type, v_lesson.lesson_type)
  WHERE id = p_lesson_id;

  IF p_custom_date IS NOT NULL AND p_custom_time IS NOT NULL AND length(trim(p_custom_time)) > 0 THEN
    INSERT INTO public.lesson_time_overrides (lesson_id, att_date, lesson_time)
    VALUES (p_lesson_id, p_custom_date, public._validate_time(p_custom_time))
    ON CONFLICT (lesson_id, att_date) DO UPDATE SET lesson_time = EXCLUDED.lesson_time;
  END IF;
  -- Yangilangan ma'lumotlarni darhol qaytarish (sayt qayta so'rov yubormaydi)
  RETURN public.rpc_get_bootstrap(p_token);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_admin_delete_lesson(
  p_token TEXT,
  p_lesson_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
BEGIN
  v_caller := public._require_role(p_token, 'admin');
  DELETE FROM public.lessons WHERE id = p_lesson_id;
  -- Yangilangan ma'lumotlarni darhol qaytarish (sayt qayta so'rov yubormaydi)
  RETURN public.rpc_get_bootstrap(p_token);
END;
$$;

-- Admin yopilgan davomatni tuzatadi yoki unutilganini kiritadi (40 daqiqalik muddat adminga taalluqli emas)
CREATE OR REPLACE FUNCTION public.rpc_admin_save_attendance(
  p_token TEXT,
  p_lesson_id TEXT,
  p_date DATE,
  p_records JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
  v_lesson public.lessons;
  v_time TEXT;
BEGIN
  v_caller := public._require_role(p_token, 'admin');

  SELECT * INTO v_lesson FROM public.lessons WHERE id = p_lesson_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dars topilmadi' USING ERRCODE = '22023';
  END IF;
  IF p_date IS NULL THEN
    RAISE EXCEPTION 'Sana ko''rsatilmagan' USING ERRCODE = '22023';
  END IF;
  IF p_records IS NULL OR jsonb_typeof(p_records) <> 'object' THEN
    RAISE EXCEPTION 'Davomat ma''lumotlari noto''g''ri' USING ERRCODE = '22023';
  END IF;

  -- Jadval keyin o'zgargan bo'lsa ham, avval saqlangan davomatni tuzatish mumkin
  v_time := COALESCE(
    public._attendance_time(v_lesson, p_date),
    (SELECT s.lesson_time FROM public.attendance_sessions s WHERE s.lesson_id = p_lesson_id AND s.att_date = p_date)
  );
  IF v_time IS NULL THEN
    RAISE EXCEPTION 'Bu kuni jadvalda dars yo''q. Avval dars jadvaliga qo''shing.' USING ERRCODE = '22023';
  END IF;
  IF NOW() < (p_date + v_time::time) AT TIME ZONE 'Asia/Tashkent' THEN
    RAISE EXCEPTION 'Dars hali boshlanmagan.' USING ERRCODE = '22023';
  END IF;

  PERFORM public._store_attendance(v_lesson, p_date, v_time, p_records);
  RETURN public.rpc_get_bootstrap(p_token);
END;
$$;

-- Talaba o'z belgisini yuboradi. Ustoz davomatni saqlaguncha va 40 daqiqalik muddat tugaguncha o'zgartirishi mumkin.
CREATE OR REPLACE FUNCTION public.rpc_student_send_request(
  p_token TEXT,
  p_lesson_id TEXT,
  p_date DATE,
  p_kind TEXT,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
  v_lesson public.lessons;
  v_time TEXT;
  v_reason TEXT := left(trim(COALESCE(p_reason, '')), 300);
BEGIN
  v_caller := public._require_role(p_token, 'student');

  SELECT * INTO v_lesson FROM public.lessons WHERE id = p_lesson_id AND group_id = v_caller.group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dars topilmadi' USING ERRCODE = '42501';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('came', 'absent') THEN
    RAISE EXCEPTION 'Belgi noto''g''ri' USING ERRCODE = '22023';
  END IF;
  IF p_kind = 'absent' AND length(v_reason) < 3 THEN
    RAISE EXCEPTION 'Sababini yozing' USING ERRCODE = '22023';
  END IF;

  IF p_date IS NOT NULL THEN
    v_time := public._attendance_time(v_lesson, p_date);
  END IF;
  IF v_time IS NULL THEN
    RAISE EXCEPTION 'Bu kuni dars yo''q' USING ERRCODE = '22023';
  END IF;
  IF NOW() > public._attendance_deadline(p_date, v_time) THEN
    RAISE EXCEPTION 'Davomat vaqti tugagan' USING ERRCODE = '22023';
  END IF;
  IF p_kind = 'came' AND NOW() < (p_date + v_time::time) AT TIME ZONE 'Asia/Tashkent' THEN
    RAISE EXCEPTION 'Dars hali boshlanmagan' USING ERRCODE = '22023';
  END IF;
  IF NOW() < p_date::timestamp AT TIME ZONE 'Asia/Tashkent' THEN
    RAISE EXCEPTION 'Faqat bugungi dars uchun yuborish mumkin' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.attendance_sessions s
    JOIN public.attendance_records r ON r.session_id = s.id AND r.student_id = v_caller.id
    WHERE s.lesson_id = p_lesson_id AND s.att_date = p_date
  ) THEN
    RAISE EXCEPTION 'Ustoz davomatingizni belgilab bo''lgan' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.attendance_requests (lesson_id, att_date, student_id, kind, reason, created_at)
  VALUES (p_lesson_id, p_date, v_caller.id, p_kind, CASE WHEN p_kind = 'absent' THEN v_reason ELSE '' END, NOW())
  ON CONFLICT (lesson_id, att_date, student_id) DO UPDATE
    SET kind = EXCLUDED.kind, reason = EXCLUDED.reason, created_at = NOW();

  RETURN public.rpc_get_bootstrap(p_token);
END;
$$;

-- 7b. Uy vazifalari (ustoz)
CREATE OR REPLACE FUNCTION public.rpc_teacher_create_assignment(
  p_token TEXT,
  p_group_id TEXT,
  p_title TEXT,
  p_description TEXT,
  p_due_date DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
BEGIN
  v_caller := public._require_role(p_token, 'teacher');
  IF NOT public._teacher_has_group(v_caller.id, p_group_id) THEN
    RAISE EXCEPTION 'Bu guruh sizga biriktirilmagan' USING ERRCODE = '42501';
  END IF;
  IF length(trim(COALESCE(p_title, ''))) = 0 THEN
    RAISE EXCEPTION 'Vazifa nomi kiritilmagan' USING ERRCODE = '22023';
  END IF;
  IF p_due_date IS NULL THEN
    RAISE EXCEPTION 'Topshirish sanasi ko''rsatilmagan' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.assignments (id, group_id, teacher_id, title, description, due_date)
  VALUES ('hw_' || encode(gen_random_bytes(6), 'hex'), p_group_id, v_caller.id,
          left(trim(p_title), 200), left(COALESCE(trim(p_description), ''), 2000), p_due_date);

  RETURN public.rpc_get_bootstrap(p_token);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_teacher_save_assignment_results(
  p_token TEXT,
  p_assignment_id TEXT,
  p_results JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
  v_group_id TEXT;
BEGIN
  v_caller := public._require_role(p_token, 'teacher');
  SELECT a.group_id INTO v_group_id FROM public.assignments a
  WHERE a.id = p_assignment_id AND a.teacher_id = v_caller.id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vazifa topilmadi yoki sizga tegishli emas' USING ERRCODE = '42501';
  END IF;
  IF p_results IS NULL OR jsonb_typeof(p_results) <> 'object' THEN
    RAISE EXCEPTION 'Vazifa natijalari noto''g''ri' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.assignment_results (assignment_id, student_id, status)
  SELECT p_assignment_id, r.key, r.value
  FROM jsonb_each_text(p_results) AS r
  JOIN public.app_users u ON u.id = r.key AND u.role = 'student' AND u.group_id = v_group_id
  WHERE r.value IN ('Topshirdi', 'Topshirmadi')
  ON CONFLICT (assignment_id, student_id) DO UPDATE SET status = EXCLUDED.status;

  RETURN public.rpc_get_bootstrap(p_token);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_teacher_delete_assignment(
  p_token TEXT,
  p_assignment_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.app_users;
BEGIN
  v_caller := public._require_role(p_token, 'teacher');
  DELETE FROM public.assignments WHERE id = p_assignment_id AND teacher_id = v_caller.id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vazifa topilmadi yoki sizga tegishli emas' USING ERRCODE = '42501';
  END IF;
  RETURN public.rpc_get_bootstrap(p_token);
END;
$$;

-- 8. Ruxsatlar
-- Yordamchi funksiyalarni tashqaridan chaqirib bo'lmasin
REVOKE EXECUTE ON FUNCTION public._require_session_user(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._require_role(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._validate_time(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._validate_password(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._user_json(public.app_users) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._require_group_manager(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._teacher_has_group(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._check_login(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._check_group_name(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._validate_schedule(JSONB) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._prepare_schedule(JSONB, TEXT, DATE) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._lesson_scheduled_time(public.lessons, DATE) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._schedule_first_time(JSONB) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._attendance_time(public.lessons, DATE) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._attendance_deadline(DATE, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._store_attendance(public.lessons, DATE, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._validate_lesson_type(TEXT, TEXT) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.rpc_login(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_logout(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_change_own_password(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_get_bootstrap(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_teacher_set_default_time(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_teacher_set_day_time(TEXT, TEXT, DATE, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_teacher_save_attendance(TEXT, TEXT, DATE, TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_create_user(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_change_password(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_update_user(TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_update_group(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_teacher_create_group(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, DATE, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_teacher_set_schedule(TEXT, TEXT, JSONB, TEXT, DATE) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_teacher_update_group(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_teacher_add_student(TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_teacher_set_student_group(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_delete_user(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_create_group(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_delete_group(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_update_threshold(TEXT, INTEGER) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_create_lesson(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, DATE, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_update_lesson(TEXT, TEXT, TEXT, TEXT, DATE, TEXT, JSONB, DATE, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_delete_lesson(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_save_attendance(TEXT, TEXT, DATE, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_student_send_request(TEXT, TEXT, DATE, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_teacher_create_assignment(TEXT, TEXT, TEXT, TEXT, DATE) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_teacher_save_assignment_results(TEXT, TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_teacher_delete_assignment(TEXT, TEXT) TO anon, authenticated;

-- 9. Boshlang'ich ma'lumotlar: faqat sozlamalar va bitta admin.
-- Admin: login "admin", parol "123". Birinchi kirishda tizim parolni almashtirishni talab qiladi.
INSERT INTO public.app_settings (id, absence_threshold_percent)
VALUES (1, 20)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.app_users (id, role, full_name, login, password_hash, group_id, must_change_password)
VALUES ('usr_admin', 'admin', 'Administrator', 'admin', extensions.crypt('123', extensions.gen_salt('bf')), NULL, TRUE)
ON CONFLICT (id) DO NOTHING;
