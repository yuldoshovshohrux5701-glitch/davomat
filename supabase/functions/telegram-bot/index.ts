// Davomat tizimining Telegram boti (Supabase Edge Function).
// Token kodda emas: Supabase -> Edge Functions -> Secrets -> TELEGRAM_BOT_TOKEN.
// Funksiya sozlamasida "Verify JWT" o'chirilgan bo'lishi kerak: Telegram so'rovlari maxfiy sarlavha bilan tekshiriladi.
// Birinchi marta yoqish: funksiya manzilini brauzerda bir marta ochish kifoya (webhook o'rnatiladi).

import * as XLSX from "npm:xlsx@0.18.5";

const TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const SITE_URL = "https://yuldoshovshohrux5701-glitch.github.io/davomat/";
const FUNCTION_URL = `${SUPABASE_URL}/functions/v1/telegram-bot`;

const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentyabr", "oktyabr", "noyabr", "dekabr"];
const TYPE_LABEL: Record<string, string> = { lecture: "Ma'ruza", seminar: "Seminar" };
const STATUS_LABEL: Record<string, string> = { Keldi: "Keldi", Sababli: "Sababli", Kelmadi: "Sababsiz" };

const BTN = { came: "Keldim", absent: "Kira olmayman", mine: "Hisobim", today: "Bugungi davomat", report: "Hisobot", time: "Dars soati", msg: "Xabar yuborish", admin: "Adminga murojaat" };
const MENU: Record<string, unknown> = {
  student: { keyboard: [[BTN.came, BTN.absent], [BTN.mine, BTN.admin]], resize_keyboard: true },
  teacher: { keyboard: [[BTN.today, BTN.time], [BTN.report, BTN.msg], [BTN.admin]], resize_keyboard: true },
  admin: { keyboard: [[BTN.today, BTN.time], [BTN.report, BTN.msg]], resize_keyboard: true },
};

// deno-lint-ignore no-explicit-any
type Any = any;

class UserError extends Error {}

const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function tg(method: string, body: Record<string, unknown>): Promise<Any> {
  const res = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!data.ok) console.error(method, data.description);
  return data;
}

const send = (chat: number, text: string, markup?: unknown) =>
  tg("sendMessage", { chat_id: chat, text, parse_mode: "HTML", ...(markup ? { reply_markup: markup } : {}) });

async function rpc(fn: string, params: Record<string, unknown>): Promise<Any> {
  const headers: Record<string, string> = { apikey: SERVICE_KEY, "Content-Type": "application/json" };
  if (SERVICE_KEY.startsWith("eyJ")) headers.Authorization = `Bearer ${SERVICE_KEY}`;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: "POST", headers, body: JSON.stringify(params) });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    // Bular foydalanuvchiga tushunarli qilib yozilgan xatolar
    if (["22023", "42501", "28000"].includes(data?.code) && !/permission denied/i.test(data.message)) throw new UserError(data.message);
    throw new Error(`${fn}: ${text}`);
  }
  return data;
}

async function webhookSecret() {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`webhook:${TOKEN}`));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// "9:30", "15.30", "15-30", "1530", "soat 15:30 da", "15" -> "09:30", "15:30", "15:00"
function parseTime(raw: string): string | null {
  const clean = raw.trim().toLowerCase().replace(/^soat\s*/, "").replace(/\s*(da|ga)$/, "");
  const m = clean.match(/^(\d{1,2})(?:\s*[:.,;\-： ]?\s*(\d{2}))?$/);
  if (!m) return null;
  const min = m[2] ?? "00";
  if (Number(m[1]) > 23 || Number(min) > 59) return null;
  return `${m[1].padStart(2, "0")}:${min}`;
}

function currentMonth() {
  const d = new Date(Date.now() + 5 * 3600_000);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

const decisionButtons = (id: number, kind: string) => ({
  inline_keyboard: [kind === "came"
    ? [{ text: "Tasdiqlash", callback_data: `y:${id}` }, { text: "Rad etish", callback_data: `x:${id}` }]
    : [{ text: "Sababli", callback_data: `y:${id}` }, { text: "Sababsiz", callback_data: `x:${id}` }]],
});

const requestText = (r: Any) =>
  r.kind === "came"
    ? `<b>${esc(r.name)}</b> "Keldim" deb belgiladi.`
    : `<b>${esc(r.name)}</b> darsga kira olmaydi.\nSababi: ${esc(r.reason)}`;

// ==================== EXCEL HISOBOT ====================
function sheet(rows: Any[][], widths: number[]) {
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = widths.map((wch) => ({ wch }));
  return ws;
}

function workbook(data: Any): Uint8Array {
  // Talaba bo'yicha jami
  const totals = new Map<string, Any[]>();
  for (const [, , , group, , student, status] of data.attendance) {
    const key = `${group}|${student}`;
    const row = totals.get(key) ?? [student, group, 0, 0, 0, 0];
    row[2] += 1;
    row[status === "Keldi" ? 3 : status === "Sababli" ? 4 : 5] += 1;
    totals.set(key, row);
  }
  const summary = [...totals.values()].sort((a, b) => `${a[1]} ${a[0]}`.localeCompare(`${b[1]} ${b[0]}`));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet([["Talaba", "Guruh", "Darslar", "Keldi", "Sababli", "Sababsiz"], ...summary], [30, 14, 10, 8, 10, 10]), "Jami");
  XLSX.utils.book_append_sheet(wb, sheet([["Sana", "Soat", "Fan", "Guruh", "Ustoz", "Talaba", "Holat"], ...data.attendance], [12, 7, 30, 14, 24, 30, 10]), "Davomat");
  XLSX.utils.book_append_sheet(wb, sheet([["Muddat", "Vazifa", "Guruh", "Ustoz", "Talaba", "Holat"], ...data.homework], [12, 30, 14, 24, 30, 14]), "Vazifalar");
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
}

// Fayl serverda saqlanmaydi: xotirada yig'iladi va darhol yuboriladi
async function sendExcel(chat: number, teacherId: string | null, month: string) {
  const data = await rpc("bot_export", { p_teacher_id: teacherId, p_month: month });
  const [year, m] = month.split("-");
  const name = `${MONTHS[Number(m) - 1]} ${year}`;
  const form = new FormData();
  form.append("chat_id", String(chat));
  form.append("caption", `📊 ${name}: davomat va vazifalar\nDavomat yozuvlari: ${data.attendance.length}`);
  form.append("document", new Blob([workbook(data)]), `davomat-${year}-${m}.xlsx`);
  const res = await fetch(`https://api.telegram.org/bot${TOKEN}/sendDocument`, { method: "POST", body: form });
  return Boolean((await res.json()).ok);
}

// Toshkent vaqti bo'yicha joriy yoki o'tgan oy (YYYY-MM-01)
function monthStart(previous: boolean) {
  const d = new Date(Date.now() + 5 * 3600 * 1000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - (previous ? 1 : 0), 1)).toISOString().slice(0, 10);
}

async function sendFile(chat: number, arg: string) {
  const t = await rpc("bot_export_target", { p_chat: chat });
  const ok = await sendExcel(t.chat, t.teacherId, monthStart(/tgan/i.test(arg)));
  if (!ok) await send(chat, "Faylni yuborib bo'lmadi. Kanal ulangan bo'lsa, bot unda admin ekanini tekshiring.");
  else if (t.chat !== chat) await send(chat, `✅ Fayl "${esc(t.channel)}" kanaliga yuborildi.`);
}

async function monthlyReports() {
  const { months, targets } = await rpc("bot_take_reports", {});
  let sent = 0;
  for (const month of months) {
    for (const t of targets) {
      if (await sendExcel(t.chat, t.teacherId, month).catch(() => false)) sent++;
    }
  }
  return { ok: true, months: months.length, sent };
}

async function linkChannel(chat: number, channel: Any) {
  const test = await send(channel.id, "✅ Kanal ulandi. Har oyning 1-sanasida davomat hisoboti (Excel) shu yerga keladi.");
  if (!test.ok) {
    await send(chat, "Kanalga yozib bo'lmadi. Avval botni kanalga <b>administrator</b> qilib qo'shing (xabar joylash huquqi bilan), keyin postni qayta uzating.");
    return;
  }
  await rpc("bot_set_channel", { p_chat: chat, p_channel: channel.id, p_title: channel.title });
  await send(chat, `✅ "${esc(channel.title)}" kanali ulandi.\n\nHozir sinab ko'rish: /fayl`);
}

async function channelHelp(chat: number, arg: string) {
  if (/chir|uzish/i.test(arg)) {
    await rpc("bot_set_channel", { p_chat: chat, p_channel: null, p_title: null });
    await send(chat, "Kanal uzildi. Oylik fayl shu chatga keladi.");
    return;
  }
  await send(chat, "📢 <b>Hisobot kanalini ulash</b>\n\n1. Yopiq kanal oching.\n2. Botni kanalga administrator qilib qo'shing.\n3. Kanalga biror narsa yozib, o'sha postni shu yerga uzating (forward).\n\nKanalni uzish: /kanal o'chirish");
}

// ==================== BUYRUQLAR MENYUSI ====================
const START = { command: "start", description: "Bosh menyu" };
const ADMIN = { command: "admin", description: "Adminga murojaat" };
const LOGOUT = { command: "chiqish", description: "Botdan chiqish" };
const FILE = { command: "fayl", description: "Excel hisobot (o'tgan oy: /fayl otgan)" };
const COMMANDS: Record<string, { command: string; description: string }[]> = {
  admin: [
    START,
    { command: "soat", description: "Bugungi dars soati, masalan /soat 15:30" },
    { command: "davomat", description: "Bugungi davomat" },
    { command: "hisobot", description: "Guruhning oylik hisobi" },
    { command: "xabar", description: "Talabalarga umumiy xabar" },
    FILE,
    { command: "kanal", description: "Hisobot kanalini ulash" },
    LOGOUT,
  ],
  teacher: [
    START,
    { command: "soat", description: "Bugungi dars soati, masalan /soat 15:30" },
    { command: "davomat", description: "Bugungi davomat" },
    { command: "hisobot", description: "Guruhning oylik hisobi" },
    { command: "xabar", description: "Talabalarga umumiy xabar" },
    FILE,
    ADMIN,
    LOGOUT,
  ],
  student: [START, { command: "hisobim", description: "Shu oydagi hisobim" }, ADMIN, LOGOUT],
};

// Har bir chatga o'z roliga mos buyruqlar; rol bo'lmasa (kirilmagan) faqat umumiy /start qoladi
async function syncCommands(chat: number, role?: string) {
  const scope = { type: "chat", chat_id: chat };
  if (role) await tg("setMyCommands", { scope, commands: COMMANDS[role] });
  else await tg("deleteMyCommands", { scope });
}

// ==================== KIRISH ====================
async function askLogin(chat: number, intro = "") {
  await syncCommands(chat);
  await rpc("bot_set_state", { p_chat: chat, p_state: { step: "login" } });
  await send(chat, `${intro}Saytdagi <b>loginingizni</b> yozing:`, { remove_keyboard: true });
}

async function finishLogin(chat: number, login: string, password: string, messageId: number) {
  // Parol chatda qolmasin
  await tg("deleteMessage", { chat_id: chat, message_id: messageId });
  const res = await rpc("bot_login", { p_chat: chat, p_login: login, p_password: password });
  if (res.error === "must_change") {
    await rpc("bot_set_state", { p_chat: chat, p_state: {} });
    await send(chat, `Sizda hali vaqtinchalik parol turibdi. Avval saytga kirib, o'z parolingizni qo'ying:\n${SITE_URL}\n\nKeyin shu yerda /start ni bosing.`);
    return;
  }
  if (res.error) return askLogin(chat, `${esc(res.error)}\n\n`);
  await syncCommands(chat, res.role);
  await send(chat, `Xush kelibsiz, <b>${esc(res.fullName)}</b>! Parolingiz yozilgan xabar o'chirildi.\n\n${helpText(res.role)}`, MENU[res.role]);
}

function helpText(role: string) {
  if (role === "admin") {
    return "<b>Buyruqlar</b>\n/soat 15:30 — dars soatini belgilash\n/davomat — bugungi davomat\n/hisobot — oylik hisob\n/xabar — talabalarga umumiy xabar\n\nUstoz va talabalarning murojaatlari shu yerga keladi. Javob berish uchun xabar ostidagi <b>Javob yozish</b> ni bosing.\n\nDars va jadvalni saytda boshqarasiz.\n/fayl — shu oyning Excel hisoboti\n/kanal — oylik hisobot kanalini ulash\n/chiqish — botdan chiqish";
  }
  return role === "teacher"
    ? "<b>Buyruqlar</b>\n/soat 15:30 — bugungi dars soatini talabalarga yuborish\n/davomat — bugungi ro'yxat va javob kutayotganlar\n/hisobot — guruh bo'yicha oylik hisob\n/xabar — talabalarga umumiy xabar\n/fayl — Excel hisobot\n/admin — adminga murojaat\n/chiqish — botdan chiqish"
    : "Darsga kirganda <b>Keldim</b> ni bosing. Kira olmasangiz, <b>Kira olmayman</b> ni bosib, sababini yozing.\nUstozga gapingiz bo'lsa, shunchaki yozib yuboring.\n\n/admin — adminga murojaat\n/hisobim — shu oyda nechta dars qoldirganingiz\n/chiqish — botdan chiqish";
}

// ==================== TALABA ====================
async function studentCame(chat: number, lesson: string | null, date: string | null) {
  await submitRequest(chat, { p_lesson_id: lesson, p_date: date, p_kind: "came", p_reason: "" });
}

async function studentAbsent(chat: number, lesson: string | null, date: string | null) {
  const r = await rpc("bot_student_request", { p_chat: chat, p_lesson_id: lesson, p_date: date, p_kind: "absent", p_reason: "", p_check: true });
  await rpc("bot_set_state", { p_chat: chat, p_state: { step: "reason", lesson: r.lessonId, date: r.date } });
  await send(chat, `${esc(r.title)}, soat ${r.time}.\nNega kira olmaysiz? Sababini yozing (masalan: Kasal bo'lib qoldim).\n\nBekor qilish: /bekor`);
}

async function submitRequest(chat: number, params: Record<string, unknown>) {
  const r = await rpc("bot_student_request", { p_chat: chat, ...params, p_check: false });
  await rpc("bot_set_state", { p_chat: chat, p_state: {} });
  const sent = r.chat ? await send(r.chat, `${esc(r.group)}, ${esc(r.title)}, soat ${r.time}\n\n${requestText(r)}`, decisionButtons(r.requestId, r.kind)) : null;
  await send(chat, sent?.ok
    ? "Ustozga yuborildi. Javobini shu yerda olasiz."
    : "Belgingiz saqlandi, lekin ustoz hali botga ulanmagan. Unga o'zingiz ham xabar bering.", MENU.student);
}

async function studentReport(chat: number) {
  const rows = await rpc("bot_my_report", { p_chat: chat });
  const lines = rows.map((r: Any) => {
    const missed = r.excused + r.absent;
    return `<b>${TYPE_LABEL[r.type]}</b>: ${r.total} ta darsdan ${missed} tasini qoldirdingiz${missed ? ` (sababli: ${r.excused}, sababsiz: ${r.absent})` : ""}`;
  });
  await send(chat, `Hisobingiz, ${currentMonth()}\n\n${lines.join("\n") || "Bu oyda hali davomat yozilmagan."}`);
}

// ==================== USTOZ ====================
async function teacherTime(chat: number, arg: string) {
  const time = arg ? parseTime(arg) : null;
  if (!time) {
    // Keyingi xabar soat deb qabul qilinadi
    await rpc("bot_set_state", { p_chat: chat, p_state: { step: "time" } });
    await send(chat, `${arg ? "Soatni tushunmadim. " : ""}Dars soatini yozing, masalan: <code>15:30</code>\n\nBekor qilish: /bekor`);
    return;
  }
  await rpc("bot_set_state", { p_chat: chat, p_state: {} });
  const [lessons, missing] = await Promise.all([
    rpc("bot_teacher_lessons", { p_chat: chat }),
    rpc("bot_missing_lessons", { p_chat: chat }),
  ]);
  const hhmm = time.replace(":", "");
  if (!lessons.length) {
    await send(chat, "Sizga hali dars biriktirilmagan.");
  } else if (lessons.length === 1 && !missing.length) {
    await announceTime(chat, lessons[0].id, time);
  } else {
    await send(chat, `Qaysi dars soat ${time} da bo'ladi?`, {
      inline_keyboard: [
        ...lessons.map((l: Any) => [{
          text: `${l.group}: ${l.title}${l.time ? ` (hozir ${l.time})` : ""}`,
          callback_data: `t:${l.id}:${hhmm}`,
        }]),
        ...missing.map((m: Any) => [{
          text: `➕ ${m.group}: ${TYPE_LABEL[m.type]}`,
          callback_data: `c:${m.groupId}:${m.type === "seminar" ? "S" : "L"}${hhmm}`,
        }]),
      ],
    });
  }
}

async function announceTime(chat: number, lesson: string, time: string) {
  await announce(chat, await rpc("bot_set_time", { p_chat: chat, p_lesson_id: lesson, p_time: time }));
}

async function announce(chat: number, r: Any) {
  const markup = {
    inline_keyboard: [[
      { text: BTN.came, callback_data: `n:${r.lessonId}:${r.date}` },
      { text: BTN.absent, callback_data: `a:${r.lessonId}:${r.date}` },
    ]],
  };
  const results = await Promise.all(r.chats.map((c: number) =>
    send(c, `<b>Bugungi dars soat ${r.time} da</b>\n${esc(r.title)}, ${esc(r.group)}\n\nDarsga kirganda "Keldim"ni bosing. Kira olmasangiz, "Kira olmayman"ni bosing.`, markup)
      .catch(() => ({ ok: false }))
  ));
  const ok = results.filter((x) => x.ok).length;
  const rest = r.students - ok;
  if (r.teacherChat) await send(r.teacherChat, `🔄 Admin bugungi dars soatini o'zgartirdi: <b>${r.time}</b>\n${esc(r.title)}, ${esc(r.group)}`).catch(() => {});
  await send(chat, `${esc(r.group)}, ${esc(r.title)}: soat ${r.time}.\nXabar ${ok} nafar talabaga yuborildi.${rest ? `\n${rest} nafari hali botga ulanmagan.` : ""}`);
}

async function teacherToday(chat: number) {
  const lessons = (await rpc("bot_teacher_lessons", { p_chat: chat })).filter((l: Any) => l.time);
  if (!lessons.length) {
    await send(chat, "Bugun dars yo'q. Dars belgilash uchun: <code>/soat 15:30</code>");
  } else if (lessons.length === 1) {
    await showAttendance(chat, lessons[0].id);
  } else {
    await send(chat, "Qaysi dars?", {
      inline_keyboard: lessons.map((l: Any) => [{ text: `${l.time} ${l.group}: ${l.title}`, callback_data: `l:${l.id}` }]),
    });
  }
}

async function showAttendance(chat: number, lesson: string) {
  const r = await rpc("bot_attendance", { p_chat: chat, p_lesson_id: lesson });
  const pending = r.students.filter((s: Any) => !s.status && s.requestId);
  const silent = r.students.filter((s: Any) => !s.status && !s.requestId);
  const lines = r.students.map((s: Any, i: number) =>
    `${i + 1}. ${esc(s.name)}: ${s.status ? `<b>${STATUS_LABEL[s.status]}</b>` : s.requestId ? "javobingizni kutmoqda" : "belgi yo'q"}`
  );
  await send(
    chat,
    `<b>${esc(r.group)}, ${esc(r.title)}</b>, soat ${r.time}\n\n${lines.join("\n") || "Guruhda talaba yo'q."}`,
    r.open && silent.length
      ? { inline_keyboard: [[{ text: `Belgi yubormagan ${silent.length} nafarni "Sababsiz" qilish`, callback_data: `r:${lesson}` }]] }
      : undefined,
  );
  for (const s of pending) await send(chat, requestText(s), decisionButtons(s.requestId, s.kind));
}

async function teacherReport(chat: number) {
  const groups = await rpc("bot_group_report", { p_chat: chat });
  if (!groups.length) {
    await send(chat, "Sizga hali dars biriktirilmagan.");
    return;
  }
  for (const g of groups) {
    const held = g.rows.some((r: Any) => r.total > 0);
    const lines = g.rows.map((r: Any, i: number) => {
      const missed = r.excused + r.absent;
      return `${i + 1}. ${esc(r.name)}: ${missed ? `<b>${missed}</b> ta qoldirgan, ${r.excused} tasi sababli` : "qoldirmagan"} (jami ${r.total})`;
    });
    await send(chat, `<b>${esc(g.group)}, ${TYPE_LABEL[g.type]}</b>, ${currentMonth()}\n\n${!g.rows.length ? "Guruhda talaba yo'q." : held ? lines.join("\n") : "Bu oyda hali davomat yozilmagan."}`);
  }
}

// ==================== YOZISHMA ====================
const MAX_TEXT = 3000;

async function deliver(chats: number[], text: string, markup?: unknown) {
  const results = await Promise.all(chats.map((c) => send(c, text, markup).catch(() => ({ ok: false }))));
  return results.filter((x) => x.ok).length;
}

async function teacherMessage(chat: number) {
  const groups = await rpc("bot_teacher_groups", { p_chat: chat });
  if (!groups.length) {
    await send(chat, "Sizga hali guruh biriktirilmagan.");
  } else if (groups.length === 1) {
    await askBroadcast(chat, groups[0].id);
  } else {
    await send(chat, "Qaysi guruhga yozasiz?", {
      inline_keyboard: [
        ...groups.map((g: Any) => [{ text: g.name, callback_data: `g:${g.id}` }]),
        [{ text: "Barcha guruhlarga", callback_data: "g:all" }],
      ],
    });
  }
}

async function askBroadcast(chat: number, group: string) {
  await rpc("bot_broadcast", { p_chat: chat, p_group_id: group === "all" ? null : group });
  await rpc("bot_set_state", { p_chat: chat, p_state: { step: "broadcast", group } });
  await send(chat, "Talabalarga yuboriladigan xabarni yozing.\n\nBekor qilish: /bekor");
}

async function sendBroadcast(chat: number, group: string, text: string) {
  const r = await rpc("bot_broadcast", { p_chat: chat, p_group_id: group === "all" ? null : group });
  await rpc("bot_set_state", { p_chat: chat, p_state: {} });
  const ok = await deliver(r.chats, `<b>${esc(r.from)}:</b>\n${esc(text.slice(0, MAX_TEXT))}`);
  const rest = r.students - ok;
  await send(chat, `Xabar ${ok} nafar talabaga yuborildi.${rest ? `\n${rest} nafariga yetib bormadi: botga ulanmagan.` : ""}`, MENU[r.role]);
}

async function studentMessage(chat: number, text: string) {
  const r = await rpc("bot_to_teacher", { p_chat: chat });
  const ok = await deliver(r.chats, `<b>${esc(r.name)}</b> (${esc(r.group)}) yozdi:\n${esc(text.slice(0, MAX_TEXT))}`, {
    inline_keyboard: [[{ text: "Javob yozish", callback_data: `m:${r.studentId}` }]],
  });
  await send(chat, ok ? "Xabaringiz ustozga yuborildi." : "Ustoz hali botga ulanmagan, xabar yetib bormadi.", MENU.student);
}

async function askReply(chat: number, target: string) {
  const r = await rpc("bot_reply_target", { p_chat: chat, p_student_id: target });
  await rpc("bot_set_state", { p_chat: chat, p_state: { step: "reply", student: target } });
  await send(chat, `<b>${esc(r.name)}</b> uchun javobingizni yozing.\n\nBekor qilish: /bekor`);
}

async function sendReply(chat: number, target: string, text: string) {
  const r = await rpc("bot_reply_target", { p_chat: chat, p_student_id: target });
  await rpc("bot_set_state", { p_chat: chat, p_state: {} });
  const ok = r.chat ? await deliver([r.chat], `<b>${esc(r.from)}:</b>\n${esc(text.slice(0, MAX_TEXT))}`) : 0;
  await send(chat, ok ? `Javob ${esc(r.name)} ga yuborildi.` : "Javob yetib bormadi: u botga ulanmagan.", MENU[r.role]);
}

// ==================== ADMINGA MUROJAAT ====================
async function askAdmin(chat: number) {
  await rpc("bot_set_state", { p_chat: chat, p_state: { step: "admin" } });
  await send(chat, "Adminga murojaatingizni yozing.\n\nBekor qilish: /bekor");
}

async function sendAdmin(chat: number, text: string) {
  const r = await rpc("bot_to_admin", { p_chat: chat });
  await rpc("bot_set_state", { p_chat: chat, p_state: {} });
  const who = r.role === "teacher" ? "ustoz" : `talaba, ${r.group ?? "guruhsiz"}`;
  const ok = await deliver(r.chats, `📩 <b>Murojaat</b>\n${esc(r.name)} (${esc(who)}):\n${esc(text.slice(0, MAX_TEXT))}`, {
    inline_keyboard: [[{ text: "Javob yozish", callback_data: `m:${r.userId}` }]],
  });
  await send(chat, ok ? "Murojaatingiz adminga yuborildi." : "Admin hali botga ulanmagan, murojaat yetib bormadi.", MENU[r.role]);
}

// ==================== SAYTDAGI O'ZGARISHLAR ====================
const WEEKDAYS = ["yakshanba", "dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba"];

function formatDate(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${d.getUTCDate()}-${MONTHS[d.getUTCMonth()]}, ${WEEKDAYS[d.getUTCDay()]}`;
}

function formatSchedule(l: Any) {
  if (l.onceDate) return `Faqat ${formatDate(l.onceDate)}, soat ${l.defaultTime}`;
  const days = [1, 2, 3, 4, 5, 6, 0].filter((d) => l.weekly?.[d]);
  if (!days.length) return `Har kuni, soat ${l.defaultTime}`;
  return days.map((d) => `${WEEKDAYS[d]} ${l.weekly[d]}`).join("\n");
}

async function notify() {
  const items = await rpc("bot_take_outbox", {});
  let sent = 0;
  for (const n of items) {
    const info = `📚 <b>${esc(n.title)}</b>\n👥 Guruh: ${esc(n.group)}\n👨‍🏫 Ustoz: ${esc(n.teacher)}`;
    let text: string;
    if (n.kind === "homework") {
      text = `📝 <b>Yangi uy vazifasi</b>\n\n📌 <b>${esc(n.title)}</b>${n.description ? `\n${esc(n.description)}` : ""}\n\n👥 Guruh: ${esc(n.group)}${n.teacher ? `\n👨‍🏫 Ustoz: ${esc(n.teacher)}` : ""}\n📅 Topshirish muddati: <b>${esc(formatDate(n.date))}</b>`;
    } else if (n.kind === "soon") {
      const left = n.minutes >= 55 ? "1 soat" : `${n.minutes} daqiqa`;
      text = `⏰ <b>Dars boshlanishiga ${left} qoldi!</b>\n\n${info}\n🕒 Soat ${esc(n.time)}\n\n🎒 Tayyorlanib oling. Omad! 🍀`;
    } else if (n.kind === "day") {
      text = n.time
        ? `🔄 <b>Dars vaqti o'zgardi</b>\n\n${info}\n🗓 ${esc(formatDate(n.date))}\n🕒 Yangi vaqt: <b>${esc(n.time)}</b>`
        : `❌ <b>Dars bo'lmaydi</b>\n\n${info}\n🗓 ${esc(formatDate(n.date))}`;
    } else {
      const head = n.kind === "new" ? "🆕 <b>Yangi dars qo'shildi</b>" : "🔄 <b>Dars jadvali o'zgardi</b>";
      text = `${head}\n\n${info}\n🗓 ${esc(formatSchedule(n))}`;
    }
    sent += await deliver(n.chats, text);
  }
  return { ok: true, items: items.length, sent };
}

// ==================== XABARLAR ====================
async function onMessage(msg: Any) {
  const chat = msg.chat.id;
  if (msg.chat.type !== "private") return;
  const text = (msg.text ?? "").trim();
  const { user, state } = await rpc("bot_get_chat", { p_chat: chat });

  const cmdMatch = text.match(/^\/([a-z]+)(?:@\w+)?(?:(?:\s+|(?=\d))(.*))?$/is);
  const cmd = cmdMatch ? cmdMatch[1].toLowerCase() : "";
  const arg = cmdMatch?.[2] ?? "";

  if (!user) {
    if (cmd || !state.step) return askLogin(chat, "Assalomu alaykum! Bu davomat boti.\n\n");
    if (!text) return askLogin(chat);
    if (state.step === "login") {
      await rpc("bot_set_state", { p_chat: chat, p_state: { step: "password", login: text.slice(0, 60) } });
      await send(chat, "Endi <b>parolingizni</b> yozing. Xabaringiz darhol o'chiriladi.");
      return;
    }
    return finishLogin(chat, state.login ?? "", msg.text, msg.message_id);
  }

  if (cmd === "chiqish") {
    await rpc("bot_logout", { p_chat: chat });
    await syncCommands(chat);
    await send(chat, "Botdan chiqdingiz. Qayta kirish uchun /start ni bosing.", { remove_keyboard: true });
    return;
  }

  if (user.role === "admin") {
    const source = msg.forward_origin?.chat ?? msg.forward_from_chat;
    if (source?.type === "channel") return linkChannel(chat, source);
    if (cmd === "kanal") return channelHelp(chat, arg);
  }
  if (user.role !== "student" && cmd === "fayl") return sendFile(chat, arg);

  const isMenu = Object.values(BTN).includes(text);
  // Buyruq emas, oddiy matn
  const isPlain = Boolean(text) && !text.startsWith("/") && !isMenu;
  if (["reason", "broadcast", "reply", "admin"].includes(state.step)) {
    if (!cmd && !isMenu) {
      if (!isPlain || (state.step === "reason" && text.length < 3)) {
        await send(chat, "Matn yozing. Bekor qilish: /bekor");
        return;
      }
      if (state.step === "broadcast") return sendBroadcast(chat, state.group, text);
      if (state.step === "reply") return sendReply(chat, state.student, text);
      if (state.step === "admin") return sendAdmin(chat, text);
      await submitRequest(chat, { p_lesson_id: state.lesson, p_date: state.date, p_kind: "absent", p_reason: text });
      return;
    }
    await rpc("bot_set_state", { p_chat: chat, p_state: {} });
    if (cmd === "bekor") {
      await send(chat, "Bekor qilindi.", MENU[user.role]);
      return;
    }
  }

  if (state.step === "time") {
    if (isPlain) return teacherTime(chat, text);
    await rpc("bot_set_state", { p_chat: chat, p_state: {} });
    if (cmd === "bekor") {
      await send(chat, "Bekor qilindi.", MENU[user.role]);
      return;
    }
  }

  if (user.role !== "admin" && (text === BTN.admin || cmd === "admin")) return askAdmin(chat);

  if (user.role === "student") {
    if (text === BTN.came) return studentCame(chat, null, null);
    if (text === BTN.absent) return studentAbsent(chat, null, null);
    if (text === BTN.mine || cmd === "hisobim") return studentReport(chat);
    if (isPlain) return studentMessage(chat, text);
  } else {
    // ustoz va admin
    if (cmd === "soat") return teacherTime(chat, arg);
    if (text === BTN.time) return teacherTime(chat, "");
    if (text === BTN.today || cmd === "davomat") return teacherToday(chat);
    if (text === BTN.report || cmd === "hisobot") return teacherReport(chat);
    if (text === BTN.msg || cmd === "xabar") return teacherMessage(chat);
    // Tugmasiz, shunchaki "15:30" deb yozilsa ham
    if (isPlain && /^\d{1,2}\s*[:.]\s*\d{2}$/.test(text) && parseTime(text)) return teacherTime(chat, text);
  }
  if (cmd === "start") await syncCommands(chat, user.role);
  await send(chat, helpText(user.role), MENU[user.role]);
}

async function onCallback(cb: Any) {
  const chat = cb.message?.chat?.id;
  if (!chat) return;
  const [action, id, extra] = String(cb.data ?? "").split(":");
  const date = extra?.length === 8 ? `${extra.slice(0, 4)}-${extra.slice(4, 6)}-${extra.slice(6)}` : null;
  const messageId = cb.message.message_id;
  const replaceText = (text: string) => tg("editMessageText", { chat_id: chat, message_id: messageId, text, parse_mode: "HTML" });

  if (action === "n") return studentCame(chat, id, date);
  if (action === "a") return studentAbsent(chat, id, date);
  if (action === "t") {
    await tg("editMessageReplyMarkup", { chat_id: chat, message_id: messageId });
    return announceTime(chat, id, `${extra.slice(0, 2)}:${extra.slice(2)}`);
  }
  if (action === "c") {
    await tg("editMessageReplyMarkup", { chat_id: chat, message_id: messageId });
    return announce(chat, await rpc("bot_add_lesson", {
      p_chat: chat, p_group_id: id,
      p_type: extra[0] === "S" ? "seminar" : "lecture",
      p_time: `${extra.slice(1, 3)}:${extra.slice(3)}`,
    }));
  }
  if (action === "l") return showAttendance(chat, id);
  if (action === "g") return askBroadcast(chat, id);
  if (action === "m") return askReply(chat, id);
  if (action === "r") {
    const r = await rpc("bot_mark_rest", { p_chat: chat, p_lesson_id: id });
    await tg("editMessageReplyMarkup", { chat_id: chat, message_id: messageId });
    await Promise.allSettled(r.chats.map((c: number) =>
      send(c, `${esc(r.title)}, soat ${r.time}: belgi yubormaganingiz uchun davomatga <b>Sababsiz</b> yozildi. Xato bo'lsa, ustozga ayting.`)
    ));
    await send(chat, `${r.count} nafar talaba "Sababsiz" deb yozildi.`);
    return;
  }
  if (action === "y" || action === "x") {
    let r: Any;
    try {
      r = await rpc("bot_decide", { p_chat: chat, p_request_id: Number(id), p_ok: action === "y" });
    } catch (e) {
      if (e instanceof UserError) await tg("editMessageReplyMarkup", { chat_id: chat, message_id: messageId });
      throw e;
    }
    await replaceText(`${esc(cb.message.text)}\n\nJavob: <b>${STATUS_LABEL[r.status]}</b>`);
    if (r.chat) {
      const head = `${esc(r.title)}, soat ${r.time}`;
      await send(r.chat, action === "y"
        ? `Davomatingiz tasdiqlandi: <b>${STATUS_LABEL[r.status]}</b>\n${head}`
        : `Ustoz ${r.kind === "came" ? "belgingizni tasdiqlamadi" : "sababni qabul qilmadi"}. Davomatga <b>Sababsiz</b> yozildi.\n${head}`);
    }
  }
}

// Botda hali rasm bo'lmasa, saytdagi logotipni profil rasmi qilib qo'yadi
async function setPhoto(botId: number) {
  const photos = await tg("getUserProfilePhotos", { user_id: botId, limit: 1 });
  if (photos.ok && photos.result.total_count > 0) return "rasm allaqachon bor";
  const image = await fetch(`${SITE_URL}bot-avatar.jpg`);
  if (!image.ok) return "bot-avatar.jpg topilmadi";
  const form = new FormData();
  form.append("photo", JSON.stringify({ type: "static", photo: "attach://file" }));
  form.append("file", await image.blob(), "bot-avatar.jpg");
  const res = await (await fetch(`https://api.telegram.org/bot${TOKEN}/setMyProfilePhoto`, { method: "POST", body: form })).json();
  return res.ok ? "rasm qo'yildi" : `rasm qo'yilmadi: ${res.description}`;
}

// Webhook va buyruqlar ro'yxatini o'rnatadi. Necha marta chaqirilsa ham natija bir xil.
async function setup() {
  const me = await tg("getMe", {});
  if (!me.ok) return { ok: false, xato: "TELEGRAM_BOT_TOKEN noto'g'ri" };
  const hook = await tg("setWebhook", {
    url: FUNCTION_URL,
    secret_token: await webhookSecret(),
    allowed_updates: ["message", "callback_query"],
  });
  await tg("setMyCommands", { commands: [{ command: "start", description: "Botga kirish" }] });
  for (const c of await rpc("bot_linked", {})) await syncCommands(c.chat, c.role);
  return { ok: hook.ok, bot: `@${me.result.username}`, rasm: await setPhoto(me.result.id), excel: workbook({ attendance: [], homework: [] }).length };
}

Deno.serve(async (req) => {
  if (!TOKEN) return Response.json({ ok: false, xato: "TELEGRAM_BOT_TOKEN topilmadi" }, { status: 500 });
  if (req.method === "GET") return Response.json(await setup());
  // Baza chaqiradi. Maxfiy emas: faqat navbatdagi tayyor xabarlarni yuboradi, har birini bir marta.
  if (new URL(req.url).searchParams.has("notify")) return Response.json(await notify());
  // Oylik hisobot: faqat navbatda oy bo'lsa yuboradi (navbatni faqat baza to'ldiradi)
  if (new URL(req.url).searchParams.has("monthly")) return Response.json(await monthlyReports());
  if (req.headers.get("X-Telegram-Bot-Api-Secret-Token") !== await webhookSecret()) return new Response("Forbidden", { status: 403 });

  const update: Any = await req.json().catch(() => ({}));
  const chat = update.message?.chat?.id ?? update.callback_query?.message?.chat?.id;
  try {
    if (update.callback_query) {
      // Tugmadagi "yuklanmoqda" belgisi darhol yo'qolsin
      await tg("answerCallbackQuery", { callback_query_id: update.callback_query.id });
      await onCallback(update.callback_query);
    } else if (update.message) {
      await onMessage(update.message);
    }
  } catch (e) {
    if (!(e instanceof UserError)) console.error(e);
    if (chat) await send(chat, e instanceof UserError ? esc(e.message) : "Xatolik yuz berdi. Birozdan keyin qayta urinib ko'ring.").catch(() => {});
  }
  // Xato bo'lsa ham 200: aks holda Telegram bir xabarni qayta-qayta yuboradi
  return new Response("ok");
});
