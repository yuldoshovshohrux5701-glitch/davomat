-- IXTIYORIY: sinov uchun namuna guruhlar, ustozlar, talabalar va darslar.
-- Avval schema.sql ni ishga tushiring, keyin shu faylni.
-- Barcha namuna hisoblar paroli: 123 (birinchi kirishda almashtirish so'raladi).
-- Haqiqiy ishga tushirishdan oldin pastdagi "TOZALASH" bo'limi bilan o'chirib tashlang.

INSERT INTO public.groups (id, name, description) VALUES
  ('grp_at101', 'AT-101', 'Axborot texnologiyalari — 1-kurs'),
  ('grp_ki202', 'KI-202', 'Kompyuter injiniringi — 2-kurs')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.app_users (id, role, full_name, login, password_hash, group_id, must_change_password) VALUES
  ('usr_t1', 'teacher', 'Karimov Dilshod', 'ustoz.dilshod', extensions.crypt('123', extensions.gen_salt('bf')), NULL, TRUE),
  ('usr_t2', 'teacher', 'Raximova Malika', 'ustoz.malika', extensions.crypt('123', extensions.gen_salt('bf')), NULL, TRUE),
  ('usr_s1', 'student', 'Azizbek Tursunov', 'talaba.aziz', extensions.crypt('123', extensions.gen_salt('bf')), 'grp_at101', TRUE),
  ('usr_s2', 'student', 'Madina Alimova', 'talaba.madina', extensions.crypt('123', extensions.gen_salt('bf')), 'grp_at101', TRUE),
  ('usr_s3', 'student', 'Sardorbek Qodirov', 'talaba.sardor', extensions.crypt('123', extensions.gen_salt('bf')), 'grp_at101', TRUE),
  ('usr_s4', 'student', 'Nilufar Xasanova', 'talaba.nilufar', extensions.crypt('123', extensions.gen_salt('bf')), 'grp_at101', TRUE),
  ('usr_s5', 'student', 'Javohir Rustamov', 'talaba.javohir', extensions.crypt('123', extensions.gen_salt('bf')), 'grp_ki202', TRUE),
  ('usr_s6', 'student', 'Sevara Murodova', 'talaba.sevara', extensions.crypt('123', extensions.gen_salt('bf')), 'grp_ki202', TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.lessons (id, subject, group_id, teacher_id, default_time) VALUES
  ('les_web', 'Web dasturlash asoslari', 'grp_at101', 'usr_t1', '14:00'),
  ('les_algo', 'Algoritmlar va ma''lumotlar tuzilmasi', 'grp_at101', 'usr_t2', '16:00'),
  ('les_db', 'Ma''lumotlar bazasi', 'grp_ki202', 'usr_t1', '10:00')
ON CONFLICT (id) DO NOTHING;

-- ===== TOZALASH (namuna ma'lumotlarni o'chirish) =====
-- Quyidagi qatorlar oldidagi "-- " ni olib tashlab, alohida ishga tushiring:
-- DELETE FROM public.lessons WHERE id IN ('les_web', 'les_algo', 'les_db');
-- DELETE FROM public.app_users WHERE id IN ('usr_t1','usr_t2','usr_s1','usr_s2','usr_s3','usr_s4','usr_s5','usr_s6');
-- DELETE FROM public.groups WHERE id IN ('grp_at101', 'grp_ki202');
