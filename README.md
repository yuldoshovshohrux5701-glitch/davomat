# HEMIS Davomat Tizimi

O'quv markazi va guruhlar uchun **Admin**, **Ustoz** va **Talaba** kabinetlariga ega kunlik jadval va davomat tizimi.

## Fayllar
- `index.html` — asosiy sahifa
- `styles.css` — dizayn
- `config.js` — Supabase ulanish sozlamalari
- `app.js` — ilova mantiqi (Supabase va mahalliy demo rejimni qo'llab-quvvatlaydi)
- `supabase/schema.sql` — jadvallar, himoya (RLS) va server funksiyalari + bitta admin hisobi
- `supabase/demo_data.sql` — *ixtiyoriy* sinov ma'lumotlari (guruhlar, ustozlar, talabalar)
- `supabase/bot.sql` va `supabase/functions/telegram-bot/index.ts` — Telegram bot (token kodda emas, Supabase Edge Functions Secrets ichida: `TELEGRAM_BOT_TOKEN`)

## Davomat va vazifa qoidalari
- Davomat dars boshlanganidan keyin **40 daqiqagacha** belgilanadi, keyin yopiladi. Muddat serverda tekshiriladi: `_attendance_deadline` (schema.sql) va `ATTENDANCE_WINDOW_MIN` (app.js) bir xil bo'lishi kerak.
- Saqlangan davomat faqat shu muddat ichida "Tuzatish" orqali o'zgaradi. Yopilganini faqat admin "Davomatni tuzatish" bo'limida o'zgartira oladi.
- Admin vaqt bilan cheklanmaydi: istalgan sana uchun davomat kiritadi, tuzatadi va o'chiradi; oylik hisob, vazifalar va botdagi ustoz buyruqlari ham unga ochiq.
- Har bir darsning turi bor: ma'ruza yoki seminar. Davomat va oylik hisob ular bo'yicha alohida.
- Ustoz guruhga vazifa beradi va har bir talabani "Topshirdi" yoki "Topshirmadi" deb belgilaydi. Talaba buni o'z kabinetida ko'radi.

## Narxi
20–30 foydalanuvchi uchun **butunlay bepul** ishlaydi:
- **Supabase Free:** 500 MB baza (bunday tizim uchun yillar yetadi), 50 000 faol foydalanuvchi/oy.
- **GitHub Pages:** bepul hosting (bepul hisobda repository **public** bo'lishi kerak — bu xavfsiz, chunki parollar va ma'lumotlar bazada, kodda emas).

Bepul tarifning ikki cheklovi:
1. **7 kun hech kim kirmasa**, Supabase loyihani "uxlatib qo'yadi". Ma'lumot o'chmaydi — supabase.com'da loyihani ochib **Restore** bosiladi. Kundalik davomat uchun bu deyarli bo'lmaydi, lekin uzoq ta'tildan keyin esda tuting.
2. **Avtomatik zaxira nusxa yo'q.** Oyiga bir marta Supabase → Table Editor'dan muhim jadvallarni (`attendance_records`, `attendance_sessions`, `app_users`) CSV qilib yuklab oling.

---

## Ishga tushirish

### 1-qadam: Supabase bazasi
1. [supabase.com](https://supabase.com) da bepul hisob ochib, **New Project** yarating (Region: eng yaqini, masalan *Frankfurt*).
2. Chap menyudan **SQL Editor** → `supabase/schema.sql` dagi barcha kodni qo'yib **Run** bosing.
3. *(Ixtiyoriy, sinab ko'rish uchun)* `supabase/demo_data.sql` ni ham xuddi shunday ishga tushiring.
4. **Project Settings → API Keys** bo'limidan quyidagilarni ko'chirib oling:
   - **Project URL** (`https://xxxx.supabase.co`)
   - **Publishable key** (`sb_publishable_...`) yoki eski **anon public** kalit (`eyJ...`) — ikkalasi ham ishlaydi.

### 2-qadam: `config.js`
```js
window.APP_CONFIG = {
  SUPABASE_URL: "https://SIZNING_LOYIHA.supabase.co",
  SUPABASE_ANON_KEY: "SIZNING_PUBLISHABLE_KALIT",
  SHOW_DEMO_HINTS: false
};
```
> **Muhim:** faqat publishable/anon kalitni qo'ying. `secret` yoki `service_role` kalitni hech qachon bu faylga yozmang!

### 3-qadam: GitHub Pages
1. GitHub'da yangi **public** repository oching va shu papkadagi barcha fayllarni yuklang.
2. Repository → **Settings → Pages** → **Source:** `Deploy from a branch`, **Branch:** `main` / `(root)` → **Save**.
3. 1–2 daqiqadan so'ng `https://FOYDALANUVCHI.github.io/REPO/` havolasi ishlaydi — uni ustoz va talabalarga yuboring.

### 4-qadam: Birinchi kirish
1. `admin` / `123` bilan kiring — tizim darhol **yangi parol o'rnatishni** talab qiladi.
2. Guruhlar, ustozlar va talabalarni qo'shing, darslarni biriktiring.
3. Har bir foydalanuvchiga loginini va vaqtinchalik parolini bering. Ular birinchi kirishda o'z parolini o'rnatadi.

---

## Xavfsizlik bo'yicha
- Parollar bcrypt bilan shifrlanadi, kamida 6 belgi.
- Bitta login uchun 15 daqiqada 5 marta noto'g'ri parol kiritilsa, vaqtincha bloklanadi.
- Yangi foydalanuvchi va admin tiklagan parol — vaqtinchalik: birinchi kirishda almashtiriladi.
- Parol almashtirilganda boshqa qurilmalardagi sessiyalar yopiladi.
- Har kim chap menyudagi **"Parolni almashtirish"** tugmasi orqali o'z parolini o'zgartira oladi.
- Talaba yoki darsni o'chirish uning **davomat tarixini ham o'chiradi** — tizim oldin tasdiq so'raydi.

## Yangilash
`schema.sql` ni qayta ishga tushirish xavfsiz: mavjud ma'lumotlar saqlanadi, faqat funksiyalar yangilanadi.
Eski versiyadan yangilaganda barcha mavjud foydalanuvchilardan bir marta yangi parol so'raladi.
