-- Telegram bot uchun jadvallar va funksiyalar. Avval schema.sql, keyin shu fayl ishga tushiriladi.
-- Qayta ishga tushirish xavfsiz. bot_ funksiyalarini faqat server (service_role) chaqira oladi, sayt emas.

-- Telegram chat qaysi foydalanuvchiga tegishli. state — suhbat bosqichi (login, parol yoki sabab kutilyapti).
CREATE TABLE IF NOT EXISTS public.bot_chats (
  chat_id BIGINT PRIMARY KEY,
  user_id TEXT UNIQUE REFERENCES public.app_users(id) ON DELETE CASCADE,
  state JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Talabaning belgisi: came = "Keldim", absent = "Kira olmayman". Davomat faqat ustoz javobidan keyin yoziladi.
CREATE TABLE IF NOT EXISTS public.bot_requests (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  lesson_id TEXT NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  att_date DATE NOT NULL,
  student_id TEXT NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('came', 'absent')),
  reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (lesson_id, att_date, student_id)
);

ALTER TABLE public.bot_chats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bot_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.bot_chats FROM anon, authenticated;
REVOKE ALL ON TABLE public.bot_requests FROM anon, authenticated;

-- ===== Yordamchi funksiyalar =====
CREATE OR REPLACE FUNCTION public._bot_today()
RETURNS DATE LANGUAGE sql STABLE SET search_path = public
AS $$ SELECT (NOW() AT TIME ZONE 'Asia/Tashkent')::date; $$;

CREATE OR REPLACE FUNCTION public._bot_start(p_date DATE, p_time TEXT)
RETURNS TIMESTAMPTZ LANGUAGE sql STABLE SET search_path = public
AS $$ SELECT (p_date + p_time::time) AT TIME ZONE 'Asia/Tashkent'; $$;

CREATE OR REPLACE FUNCTION public._bot_title(p_lesson public.lessons)
RETURNS TEXT LANGUAGE sql STABLE SET search_path = public
AS $$
  SELECT CASE
    WHEN p_lesson.lesson_type = 'seminar' THEN
      CASE WHEN p_lesson.subject ILIKE '%seminar%' THEN p_lesson.subject ELSE p_lesson.subject || ' (Seminar)' END
    ELSE
      CASE WHEN p_lesson.subject ~* 'ma.?ruza' THEN p_lesson.subject ELSE p_lesson.subject || ' (Ma''ruza)' END
  END;
$$;

CREATE OR REPLACE FUNCTION public._bot_user(p_chat BIGINT, p_role TEXT)
RETURNS public.app_users
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_user public.app_users;
BEGIN
  SELECT u.* INTO v_user FROM public.bot_chats c JOIN public.app_users u ON u.id = c.user_id WHERE c.chat_id = p_chat;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Avval /start bosib, botga kiring.' USING ERRCODE = '28000';
  END IF;
  -- admin ustozning hamma buyruqlarini ishlata oladi
  IF v_user.role <> p_role AND NOT (v_user.role = 'admin' AND p_role = 'teacher') THEN
    RAISE EXCEPTION '%', CASE p_role WHEN 'teacher' THEN 'Bu buyruq faqat ustoz uchun.' ELSE 'Bu buyruq faqat talaba uchun.' END USING ERRCODE = '42501';
  END IF;
  RETURN v_user;
END;
$$;

CREATE OR REPLACE FUNCTION public._bot_status(p_lesson_id TEXT, p_date DATE, p_student_id TEXT)
RETURNS TEXT LANGUAGE sql STABLE SET search_path = public
AS $$
  SELECT r.status FROM public.attendance_sessions s
  JOIN public.attendance_records r ON r.session_id = s.id AND r.student_id = p_student_id
  WHERE s.lesson_id = p_lesson_id AND s.att_date = p_date;
$$;

CREATE OR REPLACE FUNCTION public._bot_teacher_lesson(p_teacher_id TEXT, p_lesson_id TEXT)
RETURNS public.lessons
LANGUAGE plpgsql STABLE SET search_path = public
AS $$
DECLARE
  v_lesson public.lessons;
BEGIN
  SELECT * INTO v_lesson FROM public.lessons WHERE id = p_lesson_id
    AND (teacher_id = p_teacher_id OR EXISTS (SELECT 1 FROM public.app_users WHERE id = p_teacher_id AND role = 'admin'));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dars topilmadi yoki sizga tegishli emas.' USING ERRCODE = '42501';
  END IF;
  RETURN v_lesson;
END;
$$;

-- ===== Kirish va suhbat bosqichi =====
CREATE OR REPLACE FUNCTION public.bot_get_chat(p_chat BIGINT)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'state', COALESCE((SELECT c.state FROM public.bot_chats c WHERE c.chat_id = p_chat), '{}'::jsonb),
    'user', (SELECT jsonb_build_object('id', u.id, 'role', u.role, 'fullName', u.full_name)
             FROM public.bot_chats c JOIN public.app_users u ON u.id = c.user_id WHERE c.chat_id = p_chat)
  );
$$;

CREATE OR REPLACE FUNCTION public.bot_set_state(p_chat BIGINT, p_state JSONB)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public
AS $$
  INSERT INTO public.bot_chats (chat_id, state) VALUES (p_chat, p_state)
  ON CONFLICT (chat_id) DO UPDATE SET state = EXCLUDED.state, updated_at = NOW();
$$;

-- Saytdagi login va parol bilan kirish. Urinishlar cheklovi rpc_login ichida (15 daqiqada 5 marta).
CREATE OR REPLACE FUNCTION public.bot_login(p_chat BIGINT, p_login TEXT, p_password TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions
AS $$
DECLARE
  v_res JSONB;
  v_user public.app_users;
BEGIN
  v_res := public.rpc_login(p_login, p_password);
  IF v_res ? 'error' THEN
    RETURN v_res;
  END IF;
  -- Botga sayt sessiyasi kerak emas
  DELETE FROM public.app_sessions WHERE token = v_res ->> 'token';

  SELECT * INTO v_user FROM public.app_users WHERE id = v_res #>> '{user,id}';
  IF v_user.must_change_password THEN
    RETURN jsonb_build_object('error', 'must_change');
  END IF;
  UPDATE public.bot_chats SET user_id = NULL WHERE user_id = v_user.id AND chat_id <> p_chat;
  INSERT INTO public.bot_chats (chat_id, user_id) VALUES (p_chat, v_user.id)
  ON CONFLICT (chat_id) DO UPDATE SET user_id = EXCLUDED.user_id, state = '{}'::jsonb, updated_at = NOW();
  RETURN jsonb_build_object('role', v_user.role, 'fullName', v_user.full_name);
END;
$$;

CREATE OR REPLACE FUNCTION public.bot_logout(p_chat BIGINT)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = public
AS $$ DELETE FROM public.bot_chats WHERE chat_id = p_chat; $$;

-- ===== Ustoz =====
-- Ustozning darslari. time — bugungi soat (dars bo'lmasa null). O'tib ketgan takror bir martalik darslar chiqarilmaydi.
CREATE OR REPLACE FUNCTION public.bot_teacher_lessons(p_chat BIGINT)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_user public.app_users := public._bot_user(p_chat, 'teacher');
BEGIN
  RETURN (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'group', x.grp, 'time', x.t) ORDER BY x.t NULLS LAST, x.grp, x.title), '[]'::jsonb)
    FROM (
      SELECT y.*, row_number() OVER (PARTITION BY y.group_id, y.lesson_type, lower(y.subject) ORDER BY (y.t IS NULL), y.once_date DESC NULLS FIRST) AS rn
      FROM (
        SELECT l.id, l.group_id, l.lesson_type, l.subject, l.once_date, g.name AS grp,
               public._bot_title(l) AS title, public._attendance_time(l, public._bot_today()) AS t
        FROM public.lessons l JOIN public.groups g ON g.id = l.group_id
        WHERE (v_user.role = 'admin' OR l.teacher_id = v_user.id)
      ) y
    ) x
    WHERE x.t IS NOT NULL OR x.rn = 1
  );
END;
$$;

-- /soat: bugungi dars soatini belgilaydi va xabar yuboriladigan talabalar ro'yxatini qaytaradi
CREATE OR REPLACE FUNCTION public.bot_set_time(p_chat BIGINT, p_lesson_id TEXT, p_time TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_user public.app_users := public._bot_user(p_chat, 'teacher');
  v_lesson public.lessons := public._bot_teacher_lesson(v_user.id, p_lesson_id);
  v_date DATE := public._bot_today();
  v_time TEXT := public._validate_time(p_time);
BEGIN
  PERFORM set_config('app.bot_no_notify', '1', true);
  IF NOW() > public._attendance_deadline(v_date, v_time) THEN
    RAISE EXCEPTION 'Soat % dan 40 daqiqadan ko''p vaqt o''tgan. Keyinroq soatni yozing.', v_time USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.attendance_sessions s
    WHERE s.lesson_id = p_lesson_id AND s.att_date = v_date AND s.updated_at >= public._bot_start(v_date, s.lesson_time)
  ) THEN
    RAISE EXCEPTION 'Bu darsning bugungi davomati boshlangan, soatini o''zgartirib bo''lmaydi.' USING ERRCODE = '22023';
  END IF;

  IF v_time IS DISTINCT FROM public._lesson_scheduled_time(v_lesson, v_date) THEN
    INSERT INTO public.lesson_time_overrides (lesson_id, att_date, lesson_time) VALUES (p_lesson_id, v_date, v_time)
    ON CONFLICT (lesson_id, att_date) DO UPDATE SET lesson_time = EXCLUDED.lesson_time;
  ELSE
    DELETE FROM public.lesson_time_overrides WHERE lesson_id = p_lesson_id AND att_date = v_date;
  END IF;

  RETURN jsonb_build_object(
    'lessonId', p_lesson_id, 'date', to_char(v_date, 'YYYYMMDD'), 'time', v_time,
    'title', public._bot_title(v_lesson), 'group', (SELECT name FROM public.groups WHERE id = v_lesson.group_id),
    'teacherChat', CASE WHEN v_user.role = 'admin' THEN (SELECT chat_id FROM public.bot_chats WHERE user_id = v_lesson.teacher_id) END,
    'students', (SELECT count(*) FROM public.app_users WHERE role = 'student' AND group_id = v_lesson.group_id),
    'chats', (SELECT COALESCE(jsonb_agg(c.chat_id), '[]'::jsonb) FROM public.bot_chats c
              JOIN public.app_users u ON u.id = c.user_id WHERE u.role = 'student' AND u.group_id = v_lesson.group_id)
  );
END;
$$;

-- Ustozning guruhlarida hali yaratilmagan dars turlari (masalan, seminar bor, ma'ruza yo'q)
CREATE OR REPLACE FUNCTION public.bot_missing_lessons(p_chat BIGINT)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_user public.app_users := public._bot_user(p_chat, 'teacher');
BEGIN
  RETURN (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('groupId', g.id, 'group', g.name, 'type', t.type) ORDER BY g.name, t.type), '[]'::jsonb)
    FROM public.groups g
    CROSS JOIN (VALUES ('lecture'), ('seminar')) t(type)
    WHERE EXISTS (SELECT 1 FROM public.lessons l WHERE l.group_id = g.id AND (v_user.role = 'admin' OR l.teacher_id = v_user.id))
      AND NOT EXISTS (SELECT 1 FROM public.lessons l WHERE l.group_id = g.id AND l.lesson_type = t.type AND (v_user.role = 'admin' OR l.teacher_id = v_user.id))
  );
END;
$$;

-- Yetishmayotgan darsni bugunga (bir martalik) qo'shadi va soatini belgilaydi
CREATE OR REPLACE FUNCTION public.bot_add_lesson(p_chat BIGINT, p_group_id TEXT, p_type TEXT, p_time TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions
AS $$
DECLARE
  v_user public.app_users := public._bot_user(p_chat, 'teacher');
  v_type TEXT := public._validate_lesson_type(p_type, 'lecture');
  v_time TEXT := public._validate_time(p_time);
  v_teacher TEXT;
  v_id TEXT;
BEGIN
  -- Tugma ikki marta bosilsa, dars ikkita bo'lib qolmasin
  PERFORM pg_advisory_xact_lock(hashtext('bot_add_lesson:' || p_group_id || ':' || v_type));
  SELECT l.teacher_id INTO v_teacher FROM public.lessons l
  WHERE l.group_id = p_group_id AND (v_user.role = 'admin' OR l.teacher_id = v_user.id)
  ORDER BY l.id LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bu guruh sizga biriktirilmagan.' USING ERRCODE = '42501';
  END IF;

  SELECT l.id INTO v_id FROM public.lessons l
  WHERE l.group_id = p_group_id AND l.lesson_type = v_type AND (v_user.role = 'admin' OR l.teacher_id = v_user.id)
  ORDER BY l.once_date DESC NULLS FIRST LIMIT 1;
  IF NOT FOUND THEN
    -- Talabalarga "bugungi dars soat ..." xabari ketadi, "yangi dars qo'shildi" alohida kerak emas
    PERFORM set_config('app.bot_no_notify', '1', true);
    v_id := 'les_' || encode(gen_random_bytes(6), 'hex');
    INSERT INTO public.lessons (id, subject, group_id, teacher_id, default_time, weekly_schedule, once_date, lesson_type)
    VALUES (v_id, CASE v_type WHEN 'lecture' THEN 'Ma''ruza' ELSE 'Seminar' END, p_group_id, v_teacher, v_time, '{}'::jsonb, public._bot_today(), v_type);
  END IF;
  RETURN public.bot_set_time(p_chat, v_id, v_time);
END;
$$;

-- Bugungi dars ro'yxati: har bir talabaning davomati va javob kutayotgan belgisi
CREATE OR REPLACE FUNCTION public.bot_attendance(p_chat BIGINT, p_lesson_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_user public.app_users := public._bot_user(p_chat, 'teacher');
  v_lesson public.lessons := public._bot_teacher_lesson(v_user.id, p_lesson_id);
  v_date DATE := public._bot_today();
  v_time TEXT := public._attendance_time(v_lesson, v_date);
BEGIN
  IF v_time IS NULL THEN
    RAISE EXCEPTION 'Bugun bu dars yo''q.' USING ERRCODE = '22023';
  END IF;
  RETURN jsonb_build_object(
    'lessonId', p_lesson_id, 'title', public._bot_title(v_lesson), 'time', v_time,
    'group', (SELECT name FROM public.groups WHERE id = v_lesson.group_id),
    'open', NOW() >= public._bot_start(v_date, v_time) AND (v_user.role = 'admin' OR NOW() <= public._attendance_deadline(v_date, v_time)),
    'students', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'name', u.full_name, 'status', public._bot_status(p_lesson_id, v_date, u.id),
        'requestId', q.id, 'kind', q.kind, 'reason', q.reason
      ) ORDER BY u.full_name), '[]'::jsonb)
      FROM public.app_users u
      LEFT JOIN public.bot_requests q ON q.student_id = u.id AND q.lesson_id = p_lesson_id AND q.att_date = v_date
      WHERE u.role = 'student' AND u.group_id = v_lesson.group_id
    )
  );
END;
$$;

-- Belgi yubormagan talabalarni "Kelmadi" (sababsiz) deb yozadi. Javob kutayotgan talabalarga tegilmaydi.
CREATE OR REPLACE FUNCTION public.bot_mark_rest(p_chat BIGINT, p_lesson_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_user public.app_users := public._bot_user(p_chat, 'teacher');
  v_lesson public.lessons := public._bot_teacher_lesson(v_user.id, p_lesson_id);
  v_date DATE := public._bot_today();
  v_time TEXT := public._attendance_time(v_lesson, v_date);
  v_ids TEXT[];
BEGIN
  IF v_time IS NULL THEN
    RAISE EXCEPTION 'Bugun bu dars yo''q.' USING ERRCODE = '22023';
  END IF;
  IF NOW() < public._bot_start(v_date, v_time) THEN
    RAISE EXCEPTION 'Dars hali boshlanmagan.' USING ERRCODE = '22023';
  END IF;
  IF v_user.role <> 'admin' AND NOW() > public._attendance_deadline(v_date, v_time) THEN
    RAISE EXCEPTION 'Davomat yopilgan: dars boshlanganidan 40 daqiqa o''tdi. Endi uni faqat admin tuzatadi.' USING ERRCODE = '22023';
  END IF;

  SELECT array_agg(u.id) INTO v_ids
  FROM public.app_users u
  WHERE u.role = 'student' AND u.group_id = v_lesson.group_id
    AND public._bot_status(p_lesson_id, v_date, u.id) IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.bot_requests q WHERE q.student_id = u.id AND q.lesson_id = p_lesson_id AND q.att_date = v_date);

  IF v_ids IS NOT NULL THEN
    PERFORM public._store_attendance(v_lesson, v_date, v_time, (SELECT jsonb_object_agg(i, 'Kelmadi') FROM unnest(v_ids) i));
  END IF;
  RETURN jsonb_build_object(
    'count', COALESCE(array_length(v_ids, 1), 0), 'title', public._bot_title(v_lesson), 'time', v_time,
    'chats', (SELECT COALESCE(jsonb_agg(c.chat_id), '[]'::jsonb) FROM public.bot_chats c WHERE c.user_id = ANY (v_ids))
  );
END;
$$;

-- Ustoz javobi. Talaba belgini vaqtida yuborgan bo'lsa, ustoz 24 soat ichida javob berishi mumkin (faqat bir marta).
CREATE OR REPLACE FUNCTION public.bot_decide(p_chat BIGINT, p_request_id BIGINT, p_ok BOOLEAN)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_user public.app_users := public._bot_user(p_chat, 'teacher');
  v_req public.bot_requests;
  v_lesson public.lessons;
  v_time TEXT;
  v_status TEXT;
BEGIN
  SELECT * INTO v_req FROM public.bot_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bu so''rov topilmadi.' USING ERRCODE = '22023';
  END IF;
  v_lesson := public._bot_teacher_lesson(v_user.id, v_req.lesson_id);

  v_status := public._bot_status(v_req.lesson_id, v_req.att_date, v_req.student_id);
  IF v_status IS NOT NULL THEN
    RAISE EXCEPTION 'Bu talaba allaqachon belgilangan: %.', v_status USING ERRCODE = '22023';
  END IF;
  v_time := public._attendance_time(v_lesson, v_req.att_date);
  IF v_time IS NULL THEN
    RAISE EXCEPTION 'Bu dars jadvaldan olib tashlangan.' USING ERRCODE = '22023';
  END IF;
  IF v_user.role <> 'admin' AND NOW() > public._bot_start(v_req.att_date, v_time) + INTERVAL '24 hours' THEN
    RAISE EXCEPTION 'Muddat o''tgan. Endi bu davomatni faqat admin kiritadi.' USING ERRCODE = '22023';
  END IF;

  v_status := CASE WHEN NOT p_ok THEN 'Kelmadi' WHEN v_req.kind = 'came' THEN 'Keldi' ELSE 'Sababli' END;
  PERFORM public._store_attendance(v_lesson, v_req.att_date, v_time, jsonb_build_object(v_req.student_id, v_status));
  IF public._bot_status(v_req.lesson_id, v_req.att_date, v_req.student_id) IS NULL THEN
    RAISE EXCEPTION 'Talaba endi bu guruhda emas.' USING ERRCODE = '22023';
  END IF;

  RETURN jsonb_build_object(
    'status', v_status, 'name', (SELECT full_name FROM public.app_users WHERE id = v_req.student_id),
    'title', public._bot_title(v_lesson), 'time', v_time, 'kind', v_req.kind,
    'chat', (SELECT chat_id FROM public.bot_chats WHERE user_id = v_req.student_id)
  );
END;
$$;

-- /hisobot: ustozning guruhlari bo'yicha shu oy hisobi, ma'ruza va seminar alohida
CREATE OR REPLACE FUNCTION public.bot_group_report(p_chat BIGINT)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_user public.app_users := public._bot_user(p_chat, 'teacher');
  v_from DATE := date_trunc('month', public._bot_today())::date;
BEGIN
  RETURN (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('group', g.name, 'type', x.lesson_type, 'rows', x.rows) ORDER BY g.name, x.lesson_type), '[]'::jsonb)
    FROM (
      SELECT t.group_id, t.lesson_type, (
        SELECT COALESCE(jsonb_agg(jsonb_build_object('name', u.full_name, 'total', r.total, 'excused', r.excused, 'absent', r.absent) ORDER BY u.full_name), '[]'::jsonb)
        FROM public.app_users u
        CROSS JOIN LATERAL (
          SELECT count(*) AS total, count(*) FILTER (WHERE ar.status = 'Sababli') AS excused, count(*) FILTER (WHERE ar.status = 'Kelmadi') AS absent
          FROM public.attendance_records ar
          JOIN public.attendance_sessions s ON s.id = ar.session_id
          JOIN public.lessons l ON l.id = s.lesson_id
          WHERE ar.student_id = u.id AND (v_user.role = 'admin' OR l.teacher_id = v_user.id) AND l.group_id = t.group_id AND l.lesson_type = t.lesson_type
            AND s.att_date >= v_from AND s.att_date < v_from + INTERVAL '1 month'
        ) r
        WHERE u.role = 'student' AND u.group_id = t.group_id
      ) AS rows
      FROM (SELECT DISTINCT group_id, lesson_type FROM public.lessons WHERE v_user.role = 'admin' OR teacher_id = v_user.id) t
    ) x JOIN public.groups g ON g.id = x.group_id
  );
END;
$$;

-- ===== Talaba =====
-- "Keldim" yoki "Kira olmayman". p_lesson_id bo'sh bo'lsa, hozirgi yoki eng yaqin bugungi dars olinadi.
-- p_check = TRUE: faqat mumkinligini tekshiradi (sabab so'rashdan oldin), hech narsa yozmaydi.
CREATE OR REPLACE FUNCTION public.bot_student_request(
  p_chat BIGINT, p_lesson_id TEXT, p_date DATE, p_kind TEXT, p_reason TEXT, p_check BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_user public.app_users := public._bot_user(p_chat, 'student');
  v_lesson public.lessons;
  v_pick RECORD;
  v_status TEXT;
  v_reason TEXT := left(trim(COALESCE(p_reason, '')), 300);
  v_old public.bot_requests;
  v_id BIGINT;
BEGIN
  IF p_kind IS NULL OR p_kind NOT IN ('came', 'absent') THEN
    RAISE EXCEPTION 'Belgi noto''g''ri.' USING ERRCODE = '22023';
  END IF;

  -- Kechagi kun ham qaraladi: 23:30 dagi darsning muddati yarim tundan keyin tugaydi
  SELECT x.* INTO v_pick FROM (
    SELECT l.id, d.d AS att_date, public._attendance_time(l, d.d) AS t
    FROM public.lessons l
    CROSS JOIN (VALUES (public._bot_today() - 1), (public._bot_today())) d(d)
    WHERE l.group_id = v_user.group_id
      AND (p_lesson_id IS NULL OR (l.id = p_lesson_id AND d.d = p_date))
  ) x
  WHERE x.t IS NOT NULL AND NOW() <= public._attendance_deadline(x.att_date, x.t)
  ORDER BY (NOW() >= public._bot_start(x.att_date, x.t)) DESC, public._bot_start(x.att_date, x.t)
  LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION '%', CASE WHEN p_lesson_id IS NULL THEN 'Bugun dars yo''q yoki davomat vaqti tugagan.' ELSE 'Bu darsning davomat vaqti tugagan.' END USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_lesson FROM public.lessons WHERE id = v_pick.id;

  IF p_kind = 'came' AND NOW() < public._bot_start(v_pick.att_date, v_pick.t) THEN
    RAISE EXCEPTION 'Dars hali boshlanmagan. "Keldim"ni soat % dan keyin bosing.', v_pick.t USING ERRCODE = '22023';
  END IF;
  v_status := public._bot_status(v_pick.id, v_pick.att_date, v_user.id);
  IF v_status IS NOT NULL THEN
    RAISE EXCEPTION 'Ustoz sizni allaqachon belgilagan: %. Xato bo''lsa, ustozga ayting.', v_status USING ERRCODE = '22023';
  END IF;

  IF p_check THEN
    RETURN jsonb_build_object('lessonId', v_pick.id, 'date', to_char(v_pick.att_date, 'YYYY-MM-DD'), 'title', public._bot_title(v_lesson), 'time', v_pick.t);
  END IF;
  IF p_kind = 'absent' AND length(v_reason) < 3 THEN
    RAISE EXCEPTION 'Sababini yozing.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_old FROM public.bot_requests WHERE lesson_id = v_pick.id AND att_date = v_pick.att_date AND student_id = v_user.id;
  IF v_old.kind = 'came' AND p_kind = 'came' THEN
    RAISE EXCEPTION 'Siz allaqachon "Keldim" deb belgilagansiz. Ustoz tasdig''ini kuting.' USING ERRCODE = '22023';
  END IF;

  -- Fikrini o'zgartirsa, yangi raqam beriladi: ustozdagi eski xabarning tugmalari endi ishlamaydi
  DELETE FROM public.bot_requests WHERE id = v_old.id;
  INSERT INTO public.bot_requests (lesson_id, att_date, student_id, kind, reason)
  VALUES (v_pick.id, v_pick.att_date, v_user.id, p_kind, CASE WHEN p_kind = 'absent' THEN v_reason ELSE '' END)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object(
    'requestId', v_id, 'kind', p_kind, 'reason', v_reason, 'name', v_user.full_name,
    'title', public._bot_title(v_lesson), 'time', v_pick.t, 'group', (SELECT name FROM public.groups WHERE id = v_lesson.group_id),
    'chat', (SELECT chat_id FROM public.bot_chats WHERE user_id = v_lesson.teacher_id)
  );
END;
$$;

-- /hisobim: talabaning shu oydagi hisobi, ma'ruza va seminar alohida
CREATE OR REPLACE FUNCTION public.bot_my_report(p_chat BIGINT)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_user public.app_users := public._bot_user(p_chat, 'student');
  v_from DATE := date_trunc('month', public._bot_today())::date;
BEGIN
  RETURN (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('type', x.lesson_type, 'total', x.total, 'excused', x.excused, 'absent', x.absent) ORDER BY x.lesson_type), '[]'::jsonb)
    FROM (
      SELECT l.lesson_type, count(*) AS total, count(*) FILTER (WHERE r.status = 'Sababli') AS excused, count(*) FILTER (WHERE r.status = 'Kelmadi') AS absent
      FROM public.attendance_records r
      JOIN public.attendance_sessions s ON s.id = r.session_id
      JOIN public.lessons l ON l.id = s.lesson_id
      WHERE r.student_id = v_user.id AND l.group_id = v_user.group_id
        AND s.att_date >= v_from AND s.att_date < v_from + INTERVAL '1 month'
      GROUP BY l.lesson_type
    ) x
  );
END;
$$;

-- ===== Xabarlar =====
-- Ustozning guruhlari (umumiy xabar yuborish uchun)
CREATE OR REPLACE FUNCTION public.bot_teacher_groups(p_chat BIGINT)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_user public.app_users := public._bot_user(p_chat, 'teacher');
BEGIN
  RETURN (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name) ORDER BY g.name), '[]'::jsonb)
    FROM public.groups g
    WHERE EXISTS (SELECT 1 FROM public.lessons l WHERE l.group_id = g.id AND (v_user.role = 'admin' OR l.teacher_id = v_user.id))
  );
END;
$$;

-- Umumiy xabar kimlarga boradi. p_group_id bo'sh bo'lsa, ustozning barcha guruhlari.
CREATE OR REPLACE FUNCTION public.bot_broadcast(p_chat BIGINT, p_group_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_user public.app_users := public._bot_user(p_chat, 'teacher');
  v_groups TEXT[];
BEGIN
  SELECT array_agg(DISTINCT l.group_id) INTO v_groups
  FROM public.lessons l
  WHERE (v_user.role = 'admin' OR l.teacher_id = v_user.id) AND (p_group_id IS NULL OR l.group_id = p_group_id);
  IF v_groups IS NULL THEN
    RAISE EXCEPTION 'Bu guruh sizga biriktirilmagan.' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'from', CASE WHEN v_user.role = 'admin' THEN 'Admin' ELSE 'Ustoz ' || v_user.full_name END,
    'role', v_user.role,
    'students', (SELECT count(*) FROM public.app_users WHERE role = 'student' AND group_id = ANY (v_groups)),
    'chats', (SELECT COALESCE(jsonb_agg(c.chat_id), '[]'::jsonb) FROM public.bot_chats c
              JOIN public.app_users u ON u.id = c.user_id WHERE u.role = 'student' AND u.group_id = ANY (v_groups))
  );
END;
$$;

-- Talabaning xabari shu guruhga dars beradigan ustozlarga boradi
CREATE OR REPLACE FUNCTION public.bot_to_teacher(p_chat BIGINT)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_user public.app_users := public._bot_user(p_chat, 'student');
BEGIN
  RETURN jsonb_build_object(
    'studentId', v_user.id, 'name', v_user.full_name,
    'group', (SELECT name FROM public.groups WHERE id = v_user.group_id),
    'chats', (SELECT COALESCE(jsonb_agg(c.chat_id), '[]'::jsonb) FROM public.bot_chats c
              WHERE c.user_id IN (SELECT l.teacher_id FROM public.lessons l WHERE l.group_id = v_user.group_id))
  );
END;
$$;

-- Javob: ustoz o'z talabasiga, admin esa istalgan ustoz yoki talabaga yozadi
CREATE OR REPLACE FUNCTION public.bot_reply_target(p_chat BIGINT, p_student_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_user public.app_users;
  v_target public.app_users;
BEGIN
  SELECT u.* INTO v_user FROM public.bot_chats c JOIN public.app_users u ON u.id = c.user_id WHERE c.chat_id = p_chat;
  IF NOT FOUND OR v_user.role NOT IN ('teacher', 'admin') THEN
    RAISE EXCEPTION 'Javob yozish uchun ruxsat yo''q.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_target FROM public.app_users WHERE id = p_student_id AND role IN ('student', 'teacher');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Foydalanuvchi topilmadi.' USING ERRCODE = '22023';
  END IF;
  IF v_user.role = 'teacher' AND NOT EXISTS (
    SELECT 1 FROM public.lessons l WHERE l.group_id = v_target.group_id AND l.teacher_id = v_user.id
  ) THEN
    RAISE EXCEPTION 'Bu talaba sizning guruhingizda emas.' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'from', CASE WHEN v_user.role = 'admin' THEN 'Admin' ELSE 'Ustoz ' || v_user.full_name END,
    'role', v_user.role, 'name', v_target.full_name,
    'chat', (SELECT chat_id FROM public.bot_chats WHERE user_id = v_target.id)
  );
END;
$$;

-- Ustoz yoki talabaning adminga murojaati
CREATE OR REPLACE FUNCTION public.bot_to_admin(p_chat BIGINT)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_user public.app_users;
BEGIN
  SELECT u.* INTO v_user FROM public.bot_chats c JOIN public.app_users u ON u.id = c.user_id WHERE c.chat_id = p_chat;
  IF NOT FOUND OR v_user.role NOT IN ('teacher', 'student') THEN
    RAISE EXCEPTION 'Avval /start bosib, botga kiring.' USING ERRCODE = '28000';
  END IF;
  RETURN jsonb_build_object(
    'userId', v_user.id, 'name', v_user.full_name, 'role', v_user.role,
    'group', (SELECT name FROM public.groups WHERE id = v_user.group_id),
    'chats', (SELECT COALESCE(jsonb_agg(c.chat_id), '[]'::jsonb) FROM public.bot_chats c
              JOIN public.app_users u ON u.id = c.user_id WHERE u.role = 'admin')
  );
END;
$$;

-- ===== Saytdagi o'zgarishlar haqida xabar =====
-- Dars qo'shilsa yoki soati o'zgarsa, baza shu navbatga yozadi va bot serverini chaqiradi.
CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE TABLE IF NOT EXISTS public.bot_outbox (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  lesson_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('new', 'changed', 'day', 'soon')),
  att_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Uy vazifasi haqidagi xabarda dars emas, vazifa ko'rsatiladi
ALTER TABLE public.bot_outbox ADD COLUMN IF NOT EXISTS assignment_id TEXT;
ALTER TABLE public.bot_outbox ALTER COLUMN lesson_id DROP NOT NULL;
ALTER TABLE public.bot_outbox DROP CONSTRAINT IF EXISTS bot_outbox_kind_check;
ALTER TABLE public.bot_outbox ADD CONSTRAINT bot_outbox_kind_check CHECK (kind IN ('new', 'changed', 'day', 'soon', 'homework'));
ALTER TABLE public.bot_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.bot_outbox FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public._bot_queue(p_lesson_id TEXT, p_kind TEXT, p_date DATE)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.bot_outbox (lesson_id, kind, att_date) VALUES (p_lesson_id, p_kind, p_date);
  PERFORM net.http_post(
    url := 'https://ruhfvxadkzqefmqdpdqq.supabase.co/functions/v1/telegram-bot?notify=1',
    body := '{}'::jsonb
  );
EXCEPTION WHEN OTHERS THEN
  -- Xabar yuborilmasa ham saytdagi saqlash buzilmasin
  RAISE WARNING 'bot xabari navbatga qo''yilmadi: %', SQLERRM;
END;
$$;

CREATE OR REPLACE FUNCTION public._bot_on_lesson()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF current_setting('app.bot_no_notify', true) = '1' THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'INSERT' THEN
    PERFORM public._bot_queue(NEW.id, 'new', NULL);
  ELSIF (NEW.default_time, NEW.weekly_schedule, NEW.once_date, NEW.teacher_id)
        IS DISTINCT FROM (OLD.default_time, OLD.weekly_schedule, OLD.once_date, OLD.teacher_id) THEN
    PERFORM public._bot_queue(NEW.id, 'changed', NULL);
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public._bot_on_day_time()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_lesson_id TEXT;
  v_date DATE;
BEGIN
  IF current_setting('app.bot_no_notify', true) = '1' THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'DELETE' THEN
    v_lesson_id := OLD.lesson_id;
    v_date := OLD.att_date;
  ELSIF TG_OP = 'UPDATE' AND NEW.lesson_time = OLD.lesson_time THEN
    RETURN NULL;
  ELSE
    v_lesson_id := NEW.lesson_id;
    v_date := NEW.att_date;
  END IF;
  IF v_date >= public._bot_today() THEN
    PERFORM public._bot_queue(v_lesson_id, 'day', v_date);
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public._bot_on_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  BEGIN
    INSERT INTO public.bot_outbox (kind, assignment_id) VALUES ('homework', NEW.id);
    PERFORM net.http_post(
      url := 'https://ruhfvxadkzqefmqdpdqq.supabase.co/functions/v1/telegram-bot?notify=1',
      body := '{}'::jsonb
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'vazifa xabari navbatga qo''yilmadi: %', SQLERRM;
  END;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS bot_assignment_notify ON public.assignments;
CREATE TRIGGER bot_assignment_notify AFTER INSERT ON public.assignments
  FOR EACH ROW EXECUTE FUNCTION public._bot_on_assignment();

DROP TRIGGER IF EXISTS bot_lesson_notify ON public.lessons;
CREATE TRIGGER bot_lesson_notify AFTER INSERT OR UPDATE ON public.lessons
  FOR EACH ROW EXECUTE FUNCTION public._bot_on_lesson();
DROP TRIGGER IF EXISTS bot_day_time_notify ON public.lesson_time_overrides;
CREATE TRIGGER bot_day_time_notify AFTER INSERT OR UPDATE OR DELETE ON public.lesson_time_overrides
  FOR EACH ROW EXECUTE FUNCTION public._bot_on_day_time();

-- ===== Darsga 1 soat qolganda eslatma =====
-- Har bir dars uchun bir marta (soati o'zgarsa, yangi soat bo'yicha yana eslatiladi).
CREATE TABLE IF NOT EXISTS public.bot_reminders (
  lesson_id TEXT NOT NULL,
  att_date DATE NOT NULL,
  lesson_time TEXT NOT NULL,
  PRIMARY KEY (lesson_id, att_date, lesson_time)
);
ALTER TABLE public.bot_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.bot_reminders FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public._bot_remind()
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    INSERT INTO public.bot_reminders (lesson_id, att_date, lesson_time)
    SELECT x.id, x.d, x.t
    FROM (
      -- ertangi sana yarim tundan keyingi darslar uchun
      SELECT l.id, d.d, public._attendance_time(l, d.d) AS t
      FROM public.lessons l
      CROSS JOIN (VALUES (public._bot_today()), (public._bot_today() + 1)) AS d(d)
    ) x
    WHERE x.t IS NOT NULL
      AND public._bot_start(x.d, x.t) > NOW()
      AND public._bot_start(x.d, x.t) <= NOW() + INTERVAL '60 minutes'
    ON CONFLICT DO NOTHING
    RETURNING lesson_id, att_date
  LOOP
    PERFORM public._bot_queue(r.lesson_id, 'soon', r.att_date);
  END LOOP;
  DELETE FROM public.bot_reminders WHERE att_date < public._bot_today() - 7;
END;
$$;

CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.schedule('bot-remind', '* * * * *', 'SELECT public._bot_remind()');
-- Cron tarixi cheksiz o'smasin
SELECT cron.schedule('bot-remind-cleanup', '0 3 * * *',
  $cron$DELETE FROM cron.job_run_details WHERE end_time < NOW() - INTERVAL '3 days'$cron$);

-- Navbatdagi xabarlarni oladi (har biri bir marta). O'chirilgan darslarniki va 1 soatdan eskisi tashlab yuboriladi.
CREATE OR REPLACE FUNCTION public.bot_take_outbox()
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_result JSONB;
  v_homework JSONB;
  v_assignments TEXT[];
BEGIN
  WITH gone AS (
    DELETE FROM public.bot_outbox WHERE kind = 'homework' RETURNING assignment_id, created_at
  )
  SELECT array_agg(DISTINCT assignment_id) INTO v_assignments FROM gone WHERE created_at > NOW() - INTERVAL '1 hour';
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'kind', 'homework',
    'title', a.title,
    'description', a.description,
    'group', g.name,
    'teacher', u.full_name,
    'date', to_char(a.due_date, 'YYYY-MM-DD'),
    'chats', (SELECT COALESCE(jsonb_agg(c.chat_id), '[]'::jsonb) FROM public.bot_chats c
              JOIN public.app_users s ON s.id = c.user_id
              WHERE s.role = 'student' AND s.group_id = a.group_id)
  )), '[]'::jsonb) INTO v_homework
  FROM public.assignments a
  JOIN public.groups g ON g.id = a.group_id
  LEFT JOIN public.app_users u ON u.id = a.teacher_id
  WHERE a.id = ANY (v_assignments);

  WITH taken AS (
    DELETE FROM public.bot_outbox WHERE kind <> 'homework' RETURNING *
  ), fresh AS (
    SELECT DISTINCT t.lesson_id, t.kind, t.att_date FROM taken t
    WHERE t.created_at > NOW() - INTERVAL '1 hour'
      -- Yangi dars haqida xabar ketayotgan bo'lsa, "o'zgardi" deb alohida yubormaymiz
      AND NOT (t.kind = 'changed' AND EXISTS (SELECT 1 FROM taken n WHERE n.lesson_id = t.lesson_id AND n.kind = 'new'))
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'kind', f.kind,
    'title', public._bot_title(l),
    'group', g.name,
    'teacher', u.full_name,
    'onceDate', to_char(l.once_date, 'YYYY-MM-DD'),
    'weekly', l.weekly_schedule,
    'defaultTime', l.default_time,
    'date', to_char(f.att_date, 'YYYY-MM-DD'),
    'time', CASE WHEN f.att_date IS NULL THEN NULL ELSE public._attendance_time(l, f.att_date) END,
    'minutes', CASE WHEN f.kind = 'soon' THEN
      CEIL(EXTRACT(EPOCH FROM public._bot_start(f.att_date, public._attendance_time(l, f.att_date)) - NOW()) / 60)::int END,
    'chats', (SELECT COALESCE(jsonb_agg(c.chat_id), '[]'::jsonb) FROM public.bot_chats c
              JOIN public.app_users s ON s.id = c.user_id
              WHERE s.id = l.teacher_id OR (s.role = 'student' AND s.group_id = l.group_id))
  )), '[]'::jsonb) INTO v_result
  FROM fresh f
  JOIN public.lessons l ON l.id = f.lesson_id
  JOIN public.groups g ON g.id = l.group_id
  JOIN public.app_users u ON u.id = l.teacher_id
  -- Boshlanib bo'lgan yoki bekor qilingan darsga eslatma yubormaymiz
  WHERE f.kind <> 'soon' OR public._bot_start(f.att_date, public._attendance_time(l, f.att_date)) > NOW();
  RETURN v_result || v_homework;
END;
$$;

-- Botga kirgan chatlar va ularning roli (buyruqlar menyusini yangilash uchun)
CREATE OR REPLACE FUNCTION public.bot_linked()
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('chat', c.chat_id, 'role', u.role)), '[]'::jsonb)
  FROM public.bot_chats c JOIN public.app_users u ON u.id = c.user_id;
$$;

-- ===== Oylik Excel hisobot =====
CREATE TABLE IF NOT EXISTS public.bot_settings (key TEXT PRIMARY KEY, value JSONB NOT NULL);
ALTER TABLE public.bot_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.bot_settings FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public.bot_report_queue (month DATE PRIMARY KEY);
ALTER TABLE public.bot_report_queue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.bot_report_queue FROM anon, authenticated;

-- Admin hisobot kanalini ulaydi (p_channel NULL bo'lsa, uzadi)
CREATE OR REPLACE FUNCTION public.bot_set_channel(p_chat BIGINT, p_channel BIGINT, p_title TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_user public.app_users := public._bot_user(p_chat, 'admin');
BEGIN
  IF p_channel IS NULL THEN
    DELETE FROM public.bot_settings WHERE key = 'channel';
  ELSE
    INSERT INTO public.bot_settings (key, value)
    VALUES ('channel', jsonb_build_object('id', p_channel, 'title', p_title))
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
  END IF;
END;
$$;

-- Kim qaysi faylni oladi: admin hammasini (kanal ulangan bo'lsa, o'sha yerga), ustoz faqat o'zinikini
CREATE OR REPLACE FUNCTION public.bot_export_target(p_chat BIGINT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_user public.app_users;
  v_channel JSONB;
BEGIN
  SELECT u.* INTO v_user FROM public.bot_chats c JOIN public.app_users u ON u.id = c.user_id WHERE c.chat_id = p_chat;
  IF NOT FOUND OR v_user.role NOT IN ('admin', 'teacher') THEN
    RAISE EXCEPTION 'Fayl faqat ustoz va admin uchun.' USING ERRCODE = '42501';
  END IF;
  IF v_user.role = 'admin' THEN
    SELECT value INTO v_channel FROM public.bot_settings WHERE key = 'channel';
  END IF;
  RETURN jsonb_build_object(
    'teacherId', CASE WHEN v_user.role = 'teacher' THEN v_user.id END,
    'chat', COALESCE((v_channel->>'id')::bigint, p_chat),
    'channel', v_channel->>'title'
  );
END;
$$;

-- Bir oylik davomat va vazifalar. p_teacher_id NULL bo'lsa, hammasi.
CREATE OR REPLACE FUNCTION public.bot_export(p_teacher_id TEXT, p_month DATE)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'attendance', (
      SELECT COALESCE(jsonb_agg(jsonb_build_array(
        to_char(s.att_date, 'DD.MM.YYYY'), s.lesson_time, public._bot_title(l), g.name, t.full_name, u.full_name,
        CASE r.status WHEN 'Kelmadi' THEN 'Sababsiz' ELSE r.status END
      ) ORDER BY s.att_date, s.lesson_time, g.name, u.full_name), '[]'::jsonb)
      FROM public.attendance_records r
      JOIN public.attendance_sessions s ON s.id = r.session_id
      JOIN public.lessons l ON l.id = s.lesson_id
      JOIN public.groups g ON g.id = l.group_id
      JOIN public.app_users t ON t.id = l.teacher_id
      JOIN public.app_users u ON u.id = r.student_id
      WHERE s.att_date >= date_trunc('month', p_month) AND s.att_date < date_trunc('month', p_month) + INTERVAL '1 month'
        AND (p_teacher_id IS NULL OR l.teacher_id = p_teacher_id)
    ),
    'homework', (
      SELECT COALESCE(jsonb_agg(jsonb_build_array(
        to_char(a.due_date, 'DD.MM.YYYY'), a.title, g.name, t.full_name, u.full_name, COALESCE(r.status, 'Belgilanmagan')
      ) ORDER BY a.due_date, a.title, g.name, u.full_name), '[]'::jsonb)
      FROM public.assignments a
      JOIN public.groups g ON g.id = a.group_id
      LEFT JOIN public.app_users t ON t.id = a.teacher_id
      JOIN public.app_users u ON u.group_id = a.group_id AND u.role = 'student'
      LEFT JOIN public.assignment_results r ON r.assignment_id = a.id AND r.student_id = u.id
      WHERE a.due_date >= date_trunc('month', p_month) AND a.due_date < date_trunc('month', p_month) + INTERVAL '1 month'
        AND (p_teacher_id IS NULL OR a.teacher_id = p_teacher_id)
    )
  );
$$;

-- Har oyning 1-sanasida o'tgan oy navbatga qo'yiladi va bot serveri chaqiriladi
CREATE OR REPLACE FUNCTION public._bot_monthly()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.bot_report_queue (month)
  VALUES (date_trunc('month', public._bot_today() - INTERVAL '1 month')::date)
  ON CONFLICT DO NOTHING;
  PERFORM net.http_post(
    url := 'https://ruhfvxadkzqefmqdpdqq.supabase.co/functions/v1/telegram-bot?monthly=1',
    body := '{}'::jsonb
  );
END;
$$;
-- 04:00 UTC = Toshkent vaqti bilan 09:00
SELECT cron.schedule('bot-monthly-report', '0 4 1 * *', 'SELECT public._bot_monthly()');

CREATE OR REPLACE FUNCTION public.bot_take_reports()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_months JSONB;
  v_targets JSONB;
  v_channel BIGINT;
BEGIN
  WITH taken AS (DELETE FROM public.bot_report_queue WHERE month IS NOT NULL RETURNING month)
  SELECT COALESCE(jsonb_agg(month), '[]'::jsonb) INTO v_months FROM taken;

  SELECT (value->>'id')::bigint INTO v_channel FROM public.bot_settings WHERE key = 'channel';
  SELECT COALESCE(jsonb_agg(jsonb_build_object('chat', x.chat, 'teacherId', x.teacher_id)), '[]'::jsonb) INTO v_targets
  FROM (
    SELECT v_channel AS chat, NULL::text AS teacher_id WHERE v_channel IS NOT NULL
    UNION ALL
    SELECT c.chat_id, NULL FROM public.bot_chats c JOIN public.app_users u ON u.id = c.user_id
    WHERE u.role = 'admin' AND v_channel IS NULL
    UNION ALL
    SELECT c.chat_id, u.id FROM public.bot_chats c JOIN public.app_users u ON u.id = c.user_id WHERE u.role = 'teacher'
  ) x;
  RETURN jsonb_build_object('months', v_months, 'targets', v_targets);
END;
$$;

-- ===== Ruxsatlar: faqat bot serveri =====
DO $$
DECLARE
  f REGPROCEDURE;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p
           WHERE p.pronamespace = 'public'::regnamespace AND (p.proname LIKE 'bot\_%' OR p.proname LIKE '\_bot\_%')
             AND p.prorettype <> 'trigger'::regtype LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
  REVOKE EXECUTE ON FUNCTION public._bot_on_lesson() FROM PUBLIC, anon, authenticated;
  REVOKE EXECUTE ON FUNCTION public._bot_on_day_time() FROM PUBLIC, anon, authenticated;
  REVOKE EXECUTE ON FUNCTION public._bot_on_assignment() FROM PUBLIC, anon, authenticated;
END;
$$;
