// Supabase sozlamalari
// 1. https://supabase.com saytida bepul loyiha yarating.
// 2. supabase/schema.sql faylini SQL Editor'da ishga tushiring.
// 3. Project Settings -> API Keys bo'limidan Project URL va "Publishable" (yoki eski "anon public") kalitni shu yerga qo'ying.
// Eslatma: bu kalit brauzerda ochiq turishi uchun mo'ljallangan (jadvallar RLS bilan yopilgan).
// Hech qachon "secret" yoki "service_role" kalitni bu yerga qo'ymang!
// Ikkala qiymat bo'sh bo'lsa, ilova demo rejimda (faqat shu brauzerda) ishlaydi.

window.APP_CONFIG = {
  SUPABASE_URL: "https://ruhfvxadkzqefmqdpdqq.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_hUqkea8xCsucnHap5v1cwg_ouA0oCEa",
  // Faqat demo rejimda kirish oynasida namuna loginlarni ko'rsatadi (Supabase rejimida hech qachon ko'rinmaydi)
  SHOW_DEMO_HINTS: false
};
