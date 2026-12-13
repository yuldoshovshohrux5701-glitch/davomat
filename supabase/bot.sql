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
  IF v_user.role <> p_role THEN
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
  SELECT * INTO v_lesson FROM public.lessons WHERE id = p_lesson_id AND teacher_id = p_teacher_id;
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
  IF v_user.role = 'admin' THEN
    RETURN jsonb_build_object('error', 'Bot faqat ustoz va talabalar uchun. Admin saytdan foydalanadi.');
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
        WHERE l.teacher_id = v_user.id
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
    'students', (SELECT count(*) FROM public.app_users WHERE role = 'student' AND group_id = v_lesson.group_id),
    'chats', (SELECT COALESCE(jsonb_agg(c.chat_id), '[]'::jsonb) FROM public.bot_chats c
              JOIN public.app_users u ON u.id = c.user_id WHERE u.role = 'student' AND u.group_id = v_lesson.group_id)
  );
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
    'open', NOW() BETWEEN public._bot_start(v_date, v_time) AND public._attendance_deadline(v_date, v_time),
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
  IF NOW() > public._attendance_deadline(v_date, v_time) THEN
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
  IF NOW() > public._bot_start(v_req.att_date, v_time) + INTERVAL '24 hours' THEN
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
          WHERE ar.student_id = u.id AND l.teacher_id = v_user.id AND l.group_id = t.group_id AND l.lesson_type = t.lesson_type
            AND s.att_date >= v_from AND s.att_date < v_from + INTERVAL '1 month'
        ) r
        WHERE u.role = 'student' AND u.group_id = t.group_id
      ) AS rows
      FROM (SELECT DISTINCT group_id, lesson_type FROM public.lessons WHERE teacher_id = v_user.id) t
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
    WHERE EXISTS (SELECT 1 FROM public.lessons l WHERE l.group_id = g.id AND l.teacher_id = v_user.id)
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
  WHERE l.teacher_id = v_user.id AND (p_group_id IS NULL OR l.group_id = p_group_id);
  IF v_groups IS NULL THEN
    RAISE EXCEPTION 'Bu guruh sizga biriktirilmagan.' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'teacher', v_user.full_name,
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

-- Ustoz o'z talabasiga javob yozadi
CREATE OR REPLACE FUNCTION public.bot_reply_target(p_chat BIGINT, p_student_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_user public.app_users := public._bot_user(p_chat, 'teacher');
  v_student public.app_users;
BEGIN
  SELECT * INTO v_student FROM public.app_users WHERE id = p_student_id AND role = 'student';
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.lessons l WHERE l.group_id = v_student.group_id AND l.teacher_id = v_user.id) THEN
    RAISE EXCEPTION 'Bu talaba sizning guruhingizda emas.' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'teacher', v_user.full_name, 'name', v_student.full_name,
    'chat', (SELECT chat_id FROM public.bot_chats WHERE user_id = v_student.id)
  );
END;
$$;

-- ===== Ruxsatlar: faqat bot serveri =====
DO $$
DECLARE
  f REGPROCEDURE;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p
           WHERE p.pronamespace = 'public'::regnamespace AND (p.proname LIKE 'bot\_%' OR p.proname LIKE '\_bot\_%') LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END;
$$;
