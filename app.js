(() => {
  "use strict";

  const STORAGE_KEY = "hemis_davomat_db_v1";
  const SESSION_KEY = "hemis_davomat_session_v1";
  const TOKEN_KEY = "hemis_davomat_token_v1";

  const APP_CFG = window.APP_CONFIG || {};
  const SUPABASE_URL = (APP_CFG.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const SUPABASE_ANON_KEY = (APP_CFG.SUPABASE_ANON_KEY || "").trim();
  const IS_SUPABASE = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
  const SHOW_DEMO_HINTS = APP_CFG.SHOW_DEMO_HINTS !== false;
  const MIN_PASSWORD_LENGTH = 6;

  // ==================== KUNDUZGI / KECHKI REJIM ====================
  const THEME_KEY = "hemis_davomat_theme";
  function getTheme() {
    return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  }
  function setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem(THEME_KEY, theme); } catch (_) { /* e'tiborsiz */ }
    document.querySelectorAll("[data-theme-set]").forEach((b) => {
      b.classList.toggle("active", b.dataset.themeSet === theme);
    });
  }
  function renderThemeSwitch(floating) {
    const t = getTheme();
    return `
      <div class="theme-switch ${floating ? "theme-switch-floating" : ""}" role="group" aria-label="Rejim">
        <button type="button" data-theme-set="light" class="${t === "light" ? "active" : ""}">Kun</button>
        <button type="button" data-theme-set="dark" class="${t === "dark" ? "active" : ""}">Tun</button>
      </div>
    `;
  }
  document.addEventListener("click", (e) => {
    const btn = e.target.closest && e.target.closest("[data-theme-set]");
    if (btn) setTheme(btn.dataset.themeSet);
  });

  // Soat maydonlari: brauzer tilidan qat'i nazar doim 24 soatlik (AM/PM yo'q), masalan 14:00
  const TIME24_PATTERN = "([01][0-9]|2[0-3]):[0-5][0-9]";
  const TIME24_ATTRS = `type="text" inputmode="numeric" maxlength="5" autocomplete="off" placeholder="14:00" pattern="${TIME24_PATTERN}" title="24 soatlik formatda kiriting, masalan 09:30 yoki 18:00" data-time24`;

  // "930" -> "09:30", "9" -> "09:00", "1830" -> "18:30", "12:3" -> "12:30". Noto'g'ri bo'lsa o'zgarishsiz qaytaradi.
  function normalizeTime24(raw) {
    const s = String(raw || "").trim();
    if (!s) return "";
    let h, m;
    const parts = s.split(/[:.\s]/).filter(Boolean);
    if (parts.length >= 2) {
      h = parts[0];
      m = parts[1];
    } else {
      const d = s.replace(/\D/g, "");
      if (d.length <= 2) { h = d; m = "0"; }
      else if (d.length === 3) { h = d.slice(0, 1); m = d.slice(1); }
      else { h = d.slice(0, 2); m = d.slice(2, 4); }
    }
    // Daqiqa bitta raqam bo'lsa, oxiri yozilmay qolgan deb hisoblaymiz: "12:3" -> "12:30"
    if (String(m).length === 1) m = `${m}0`;
    const hn = Number(h);
    const mn = Number(m);
    if (!Number.isInteger(hn) || !Number.isInteger(mn) || hn < 0 || hn > 23 || mn < 0 || mn > 59) return s;
    return `${pad2(hn)}:${pad2(mn)}`;
  }

  // Yozish paytida faqat raqam va ":" qoldiriladi, 2 ta raqamdan keyin ":" avtomatik qo'yiladi
  document.addEventListener("input", (e) => {
    const el = e.target;
    if (!el.matches || !el.matches("[data-time24]")) return;
    let v = el.value.replace(/[^\d:]/g, "");
    if (/^\d{4}$/.test(v)) {
      v = `${v.slice(0, 2)}:${v.slice(2)}`;
    } else if (/^\d{3}$/.test(v)) {
      // "123" -> "12:3" (12:30 yozilmoqda), "930" -> "9:30"
      v = Number(v.slice(0, 2)) <= 23 ? `${v.slice(0, 2)}:${v.slice(2)}` : `${v.slice(0, 1)}:${v.slice(1)}`;
    }
    if (v !== el.value) el.value = v.slice(0, 5);
  });
  // Enter bosilganda forma yuborilishidan oldin qiymat to'liq ko'rinishga keltiriladi
  document.addEventListener("keydown", (e) => {
    const el = e.target;
    if (e.key !== "Enter" || !el.matches || !el.matches("[data-time24]")) return;
    el.value = normalizeTime24(el.value);
  });
  // Maydondan chiqqanda to'liq ko'rinishga keltiriladi: "9" -> "09:00"
  document.addEventListener("focusout", (e) => {
    const el = e.target;
    if (!el.matches || !el.matches("[data-time24]")) return;
    el.value = normalizeTime24(el.value);
  });

  const UZ_MONTHS = [
    "Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun",
    "Iyul", "Avgust", "Sentyabr", "Oktyabr", "Noyabr", "Dekabr"
  ];

  const UZ_MONTHS_LOWER = [
    "yanvar", "fevral", "mart", "aprel", "may", "iyun",
    "iyul", "avgust", "sentyabr", "oktyabr", "noyabr", "dekabr"
  ];

  const UZ_WEEKDAYS = [
    "Yakshanba", "Dushanba", "Seshanba", "Chorshanba",
    "Payshanba", "Juma", "Shanba"
  ];

  const ROLE_LABELS = {
    admin: "Admin",
    teacher: "Ustoz",
    student: "Talaba"
  };

  // Dars turlari: davomat va hisob har biri bo'yicha alohida yuritiladi
  const LESSON_TYPES = [
    { value: "lecture", label: "Ma'ruza" },
    { value: "seminar", label: "Seminar" }
  ];

  const HOMEWORK_OPTIONS = [
    { value: "Topshirdi", btnClass: "active-present", badgeClass: "badge-success" },
    { value: "Topshirmadi", btnClass: "active-absent", badgeClass: "badge-danger" }
  ];

  // Davomat dars boshlanganidan shuncha daqiqa o'tgach yopiladi.
  // Asosiy tekshiruv serverda: schema.sql dagi _attendance_deadline bilan bir xil bo'lsin.
  const ATTENDANCE_WINDOW_MIN = 40;

  const STATUS_OPTIONS = [
    { value: "Keldi", label: "Keldi", btnClass: "active-present", badgeClass: "badge-success" },
    { value: "Kelmadi", label: "Kelmadi", btnClass: "active-absent", badgeClass: "badge-danger" },
    { value: "Sababli", label: "Sababli", btnClass: "active-excused", badgeClass: "badge-warning" }
  ];

  // ==================== DATE HELPERS ====================
  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function toISODate(date) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  }

  function parseISODate(str) {
    const [y, m, d] = str.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function addDays(dateStr, delta) {
    const d = parseISODate(dateStr);
    d.setDate(d.getDate() + delta);
    return toISODate(d);
  }

  function getTodayISO() {
    return toISODate(new Date());
  }

  function getCurrentMonthISO() {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
  }

  function formatUzDate(dateStr) {
    if (!dateStr) return "";
    const d = parseISODate(dateStr);
    return `${d.getDate()}-${UZ_MONTHS_LOWER[d.getMonth()]} ${d.getFullYear()}`;
  }

  function formatUzShortDate(dateStr) {
    if (!dateStr) return "";
    const d = parseISODate(dateStr);
    return `${d.getDate()}-${UZ_MONTHS_LOWER[d.getMonth()]}`;
  }

  function formatUzWeekday(dateStr) {
    const d = parseISODate(dateStr);
    return UZ_WEEKDAYS[d.getDay()];
  }

  function formatUzMonth(monthStr) {
    if (!monthStr) return "";
    const [y, m] = monthStr.split("-").map(Number);
    return `${UZ_MONTHS[m - 1]} ${y}`;
  }

  function getMonthDates(monthStr) {
    const [y, m] = monthStr.split("-").map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const list = [];
    for (let day = 1; day <= daysInMonth; day++) {
      list.push(`${y}-${pad2(m)}-${pad2(day)}`);
    }
    return list;
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function uid(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  // ==================== SEED DATA ====================
  function createSeedData() {
    const todayStr = getTodayISO();
    const todayDate = parseISODate(todayStr);
    const tomorrowStr = addDays(todayStr, 1);
    const afterTomorrowStr = addDays(todayStr, 2);

    const groups = [
      { id: "grp_at101", name: "AT-101", description: "Axborot texnologiyalari — 1-kurs" },
      { id: "grp_ki202", name: "KI-202", description: "Kompyuter injiniringi — 2-kurs" }
    ];

    const users = [
      {
        id: "usr_admin",
        role: "admin",
        fullName: "Narzullayev Jasur (Admin)",
        login: "admin",
        password: "123",
        groupId: null
      },
      {
        id: "usr_t1",
        role: "teacher",
        fullName: "Karimov Dilshod",
        login: "ustoz.dilshod",
        password: "123",
        groupId: null
      },
      {
        id: "usr_t2",
        role: "teacher",
        fullName: "Raximova Malika",
        login: "ustoz.malika",
        password: "123",
        groupId: null
      },
      {
        id: "usr_s1",
        role: "student",
        fullName: "Azizbek Tursunov",
        login: "talaba.aziz",
        password: "123",
        groupId: "grp_at101"
      },
      {
        id: "usr_s2",
        role: "student",
        fullName: "Madina Alimova",
        login: "talaba.madina",
        password: "123",
        groupId: "grp_at101"
      },
      {
        id: "usr_s3",
        role: "student",
        fullName: "Sardorbek Qodirov",
        login: "talaba.sardor",
        password: "123",
        groupId: "grp_at101"
      },
      {
        id: "usr_s4",
        role: "student",
        fullName: "Nilufar Xasanova",
        login: "talaba.nilufar",
        password: "123",
        groupId: "grp_at101"
      },
      {
        id: "usr_s5",
        role: "student",
        fullName: "Javohir Rustamov",
        login: "talaba.javohir",
        password: "123",
        groupId: "grp_ki202"
      },
      {
        id: "usr_s6",
        role: "student",
        fullName: "Sevara Murodova",
        login: "talaba.sevara",
        password: "123",
        groupId: "grp_ki202"
      }
    ];

    const lessons = [
      {
        id: "les_web",
        subject: "Web dasturlash asoslari",
        groupId: "grp_at101",
        teacherId: "usr_t1",
        defaultTime: "14:00",
        timeOverrides: {
          [tomorrowStr]: "15:30"
        }
      },
      {
        id: "les_algo",
        subject: "Algoritmlar va ma'lumotlar tuzilmasi",
        groupId: "grp_at101",
        teacherId: "usr_t2",
        defaultTime: "16:00",
        timeOverrides: {
          [afterTomorrowStr]: "17:00"
        }
      },
      {
        id: "les_db",
        subject: "Ma'lumotlar bazasi",
        groupId: "grp_ki202",
        teacherId: "usr_t1",
        defaultTime: "10:00",
        timeOverrides: {}
      }
    ];

    const attendance = {};

    // Seed days in the current month before today so monthly calculation is immediately rich
    const currentDayNum = todayDate.getDate();
    const year = todayDate.getFullYear();
    const month = todayDate.getMonth() + 1;
    const seedDays = [];

    for (let d = 1; d < currentDayNum; d++) {
      seedDays.push(`${year}-${pad2(month)}-${pad2(d)}`);
    }
    // If today is the 1st of the month, also seed 5 days from last month so history isn't empty
    if (seedDays.length === 0) {
      for (let i = 5; i >= 1; i--) {
        seedDays.push(addDays(todayStr, -i));
      }
    }

    const atStudents = ["usr_s1", "usr_s2", "usr_s3", "usr_s4"];
    const kiStudents = ["usr_s5", "usr_s6"];

    seedDays.forEach((dateStr, idx) => {
      // Lesson 1: Web dasturlash (AT-101)
      // usr_s3 (Sardorbek) misses often so he triggers the red threshold (>20%)
      const webRecords = {
        usr_s1: idx % 7 === 0 ? "Sababli" : "Keldi",
        usr_s2: "Keldi",
        usr_s3: idx % 2 === 0 ? "Kelmadi" : (idx % 5 === 0 ? "Sababli" : "Keldi"),
        usr_s4: idx % 4 === 0 ? "Kelmadi" : "Keldi"
      };
      attendance[`les_web__${dateStr}`] = {
        lessonId: "les_web",
        date: dateStr,
        time: "14:00",
        teacherId: "usr_t1",
        updatedAt: `${dateStr}T14:10:00`,
        records: webRecords
      };

      // Lesson 2: Algoritmlar (AT-101)
      const algoRecords = {
        usr_s1: "Keldi",
        usr_s2: idx % 6 === 0 ? "Sababli" : "Keldi",
        usr_s3: idx % 3 === 0 ? "Kelmadi" : "Keldi",
        usr_s4: "Keldi"
      };
      attendance[`les_algo__${dateStr}`] = {
        lessonId: "les_algo",
        date: dateStr,
        time: "16:00",
        teacherId: "usr_t2",
        updatedAt: `${dateStr}T16:12:00`,
        records: algoRecords
      };

      // Lesson 3: Ma'lumotlar bazasi (KI-202)
      const dbRecords = {
        usr_s5: idx % 3 === 0 ? "Kelmadi" : "Keldi",
        usr_s6: idx % 8 === 0 ? "Sababli" : "Keldi"
      };
      attendance[`les_db__${dateStr}`] = {
        lessonId: "les_db",
        date: dateStr,
        time: "10:00",
        teacherId: "usr_t1",
        updatedAt: `${dateStr}T10:15:00`,
        records: dbRecords
      };
    });

    // Make sure students exist cleanly in references
    void atStudents;
    void kiStudents;

    return {
      settings: {
        absenceThresholdPercent: 20
      },
      groups,
      users,
      lessons,
      attendance,
      assignments: [],
      requests: []
    };
  }

  // ==================== STORAGE ====================
  function loadDb() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.users && parsed.groups && parsed.lessons && parsed.attendance) {
          if (!parsed.settings) parsed.settings = { absenceThresholdPercent: 20 };
          if (!Array.isArray(parsed.assignments)) parsed.assignments = [];
          if (!Array.isArray(parsed.requests)) parsed.requests = [];
          return parsed;
        }
      }
    } catch (e) {
      console.error("Storage read error:", e);
    }
    const seed = createSeedData();
    saveDb(seed);
    return seed;
  }

  function saveDb(nextDb) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextDb));
  }

  function loadSessionUserId() {
    return localStorage.getItem(SESSION_KEY) || null;
  }

  function saveSessionUserId(userId) {
    if (userId) {
      localStorage.setItem(SESSION_KEY, userId);
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  }

  function loadToken() {
    return localStorage.getItem(TOKEN_KEY) || null;
  }

  function saveToken(token) {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  }

  async function callRpc(fnName, params = {}) {
    const headers = {
      apikey: SUPABASE_ANON_KEY,
      "Content-Type": "application/json"
    };
    // Eski "anon" kalit JWT ko'rinishida (eyJ...) — uni Authorization'ga ham qo'yamiz.
    // Yangi "publishable" kalit (sb_publishable_...) faqat apikey sarlavhasida yuboriladi.
    if (SUPABASE_ANON_KEY.startsWith("eyJ")) {
      headers.Authorization = `Bearer ${SUPABASE_ANON_KEY}`;
    }

    let res;
    try {
      res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
        method: "POST",
        headers,
        body: JSON.stringify(params)
      });
    } catch (netErr) {
      throw new Error("Internet aloqasi yo'q yoki server javob bermayapti.");
    }

    const text = await res.text();
    let payload = null;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch (e) {
        payload = null;
      }
    }

    if (!res.ok) {
      const code = payload && payload.code;
      const msg = (payload && payload.message) || "Server bilan bog'lanishda xatolik.";
      if (code === "28000" && fnName !== "rpc_login") {
        sessionToken = null;
        remoteCurrentUser = null;
        saveToken(null);
        render();
      }
      throw new Error(msg);
    }
    return payload;
  }

  // ==================== STATE ====================
  let db = IS_SUPABASE
    ? { settings: { absenceThresholdPercent: 20 }, groups: [], users: [], lessons: [], attendance: {}, assignments: [], requests: [] }
    : loadDb();
  let currentUserId = IS_SUPABASE ? null : loadSessionUserId();
  let sessionToken = IS_SUPABASE ? loadToken() : null;
  let remoteCurrentUser = null;
  let isBootstrapping = Boolean(IS_SUPABASE && sessionToken);
  let isMutating = false;
  let mutationCount = 0;

  function applyBootstrap(data) {
    remoteCurrentUser = data.currentUser || null;
    db = {
      settings: data.settings || { absenceThresholdPercent: 20 },
      groups: Array.isArray(data.groups) ? data.groups : [],
      users: Array.isArray(data.users) ? data.users : [],
      lessons: Array.isArray(data.lessons) ? data.lessons : [],
      attendance: data.attendance && typeof data.attendance === "object" ? data.attendance : {},
      assignments: Array.isArray(data.assignments) ? data.assignments : [],
      requests: Array.isArray(data.requests) ? data.requests : []
    };
  }

  // Sahifa tepasida ingichka yuklanish chizig'i (ekranni yopmaydi)
  function setBusy(on) {
    document.body.classList.toggle("is-busy", Boolean(on));
  }

  // silent: true — sahifa joyida qoladi, faqat tepada chiziq ko'rinadi.
  // silent: false — faqat birinchi yuklashda butun ekranli "yuklanmoqda" oynasi.
  async function refreshFromSupabase({ silent = false } = {}) {
    if (!IS_SUPABASE || !sessionToken) return;
    if (silent) {
      setBusy(true);
    } else {
      isBootstrapping = true;
      render();
    }
    const startedAt = mutationCount;
    try {
      const data = await callRpc("rpc_get_bootstrap", { p_token: sessionToken });
      // Shu orada biror narsa saqlangan bo'lsa, bu javob eskirgan: uni qo'llamaymiz
      if (startedAt === mutationCount) applyBootstrap(data);
    } catch (err) {
      showToast(err.message || "Ma'lumotlarni yuklashda xatolik.", "error");
    } finally {
      isBootstrapping = false;
      setBusy(false);
      render();
    }
  }

  async function runRemoteMutation(fnName, params, successMsg) {
    if (isMutating) return false;
    isMutating = true;
    mutationCount += 1;
    setBusy(true);
    try {
      const data = await callRpc(fnName, { p_token: sessionToken, ...params });
      // Server yangi ma'lumotlarni javob bilan birga qaytaradi — qayta so'rov shart emas
      if (data && typeof data === "object" && data.currentUser) {
        applyBootstrap(data);
        render();
      } else {
        await refreshFromSupabase({ silent: true });
      }
      if (successMsg) showToast(successMsg);
      return true;
    } catch (err) {
      showToast(err.message || "Amalni bajarib bo'lmadi.", "error");
      return false;
    } finally {
      isMutating = false;
      setBusy(false);
    }
  }

  const ui = {
    sidebarOpen: false,
    // Student state
    studentTab: "schedule",
    studentMonth: getCurrentMonthISO(),
    studentLessonType: "lecture",
    // Teacher state
    teacherTab: "today",
    teacherScheduleLessonId: "",
    teacherScheduleMonth: getCurrentMonthISO(),
    teacherAttendanceLessonId: "",
    teacherAttendanceDate: getTodayISO(),
    teacherDraftRecords: {},
    teacherAutoMarks: {},
    teacherDraftKey: "",
    teacherAttendanceEditing: false,
    teacherLessonType: "",
    teacherReportKey: "",
    teacherHomeworkGroupId: "",
    teacherHomeworkId: "",
    teacherHomeworkDraft: {},
    teacherReportMonth: getCurrentMonthISO(),
    // Admin state
    adminTab: "users",
    adminRoleFilter: "all",
    adminSearch: "",
    adminScheduleLessonId: ""
  };

  // ==================== DOMAIN HELPERS ====================
  function getCurrentUser() {
    if (IS_SUPABASE) return remoteCurrentUser;
    if (!currentUserId) return null;
    return db.users.find((u) => u.id === currentUserId) || null;
  }

  function getGroupName(groupId) {
    const g = db.groups.find((item) => item.id === groupId);
    return g ? g.name : "—";
  }

  function getUserName(userId) {
    const u = db.users.find((item) => item.id === userId);
    return u ? u.fullName : "—";
  }

  function getStudentsByGroup(groupId) {
    return db.users
      .filter((u) => u.role === "student" && u.groupId === groupId)
      .sort((a, b) => a.fullName.localeCompare(b.fullName, "uz"));
  }

  function getTeacherLessons(teacherId) {
    return db.lessons.filter((l) => l.teacherId === teacherId);
  }

  function getStudentLessons(student) {
    if (!student || !student.groupId) return [];
    return db.lessons.filter((l) => l.groupId === student.groupId);
  }

  // ==================== DARS TURI (MA'RUZA / SEMINAR) ====================
  function getLessonType(lesson) {
    return lesson && lesson.lessonType === "seminar" ? "seminar" : "lecture";
  }

  function lessonTypeLabel(type) {
    return LESSON_TYPES.find((t) => t.value === type).label;
  }

  // Fan nomi va turi: "Ingliz tili (Seminar)". Fan nomining o'zida tur yozilgan bo'lsa, takrorlanmaydi.
  function lessonTitle(lesson) {
    const label = lessonTypeLabel(getLessonType(lesson));
    const plain = (v) => String(v || "").toLowerCase().replace(/[‘’ʻʼ`]/g, "'");
    return plain(lesson.subject).includes(plain(label)) ? lesson.subject : `${lesson.subject} (${label})`;
  }

  function renderLessonTypeSelect(id, value) {
    return `
      <select id="${id}" class="select">
        ${LESSON_TYPES.map((t) => `<option value="${t.value}" ${t.value === value ? "selected" : ""}>${t.label}</option>`).join("")}
      </select>
    `;
  }

  // Ma'ruza / Seminar tugmalari. key — ui obyektidagi maydon nomi.
  function renderLessonTypeTabs(key) {
    return `
      <div class="tabs" role="tablist">
        ${LESSON_TYPES.map((t) => `
          <button type="button" role="tab" aria-selected="${ui[key] === t.value}" class="tab-btn ${ui[key] === t.value ? "active" : ""}" data-type-tab="${key}" data-type-value="${t.value}">${t.label}</button>
        `).join("")}
      </div>
    `;
  }

  // Bir xil fan va guruhdagi darslarni birlashtiradi (bir martalik darslar hisobda bitta qatorda chiqishi uchun)
  function groupLessonsBySubject(lessons) {
    const map = new Map();
    lessons.forEach((l) => {
      const key = [l.groupId, l.teacherId, l.subject.trim().toLowerCase()].join("|");
      if (!map.has(key)) map.set(key, { key, lesson: l, ids: [] });
      map.get(key).ids.push(l.id);
    });
    return [...map.values()];
  }

  // ==================== HAFTALIK JADVAL ====================
  // Hafta kunlari tartibi: dushanbadan boshlab (JS: 0 = yakshanba, 1 = dushanba ... 6 = shanba)
  const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
  const WEEKDAY_SHORT = { 1: "Du", 2: "Se", 3: "Chor", 4: "Pay", 5: "Ju", 6: "Sha", 0: "Yak" };

  function hasWeeklySchedule(lesson) {
    return Boolean(lesson && lesson.weeklySchedule && Object.keys(lesson.weeklySchedule).length);
  }

  // Shu sana uchun dars soati. hasLesson: false — bu kuni dars yo'q.
  function getEffectiveTime(lesson, dateStr) {
    if (!lesson) return { time: "", isCustom: false, hasLesson: false };
    if (lesson.timeOverrides && lesson.timeOverrides[dateStr]) {
      return { time: lesson.timeOverrides[dateStr], isCustom: true, hasLesson: true };
    }
    if (lesson.onceDate) {
      // Bir martalik dars: faqat o'sha sanada
      return dateStr === lesson.onceDate
        ? { time: lesson.defaultTime || "09:00", isCustom: false, hasLesson: true }
        : { time: "", isCustom: false, hasLesson: false };
    }
    if (hasWeeklySchedule(lesson)) {
      const dow = String(parseISODate(dateStr).getDay());
      const t = lesson.weeklySchedule[dow];
      return t
        ? { time: t, isCustom: false, hasLesson: true }
        : { time: "", isCustom: false, hasLesson: false };
    }
    return { time: lesson.defaultTime || "09:00", isCustom: false, hasLesson: true };
  }

  // Jadvalni qisqa matnga aylantiradi: "Du, Chor, Ju — 14:00 · Sha — 10:00" yoki "Har kuni — 14:00"
  function formatSchedule(lesson) {
    if (lesson.onceDate) {
      return `Faqat ${formatUzShortDate(lesson.onceDate)} (${formatUzWeekday(lesson.onceDate)}) — ${lesson.defaultTime || "—"}`;
    }
    if (!hasWeeklySchedule(lesson)) return `Har kuni — ${lesson.defaultTime || "—"}`;
    const sched = lesson.weeklySchedule;
    const days = WEEK_ORDER.filter((d) => sched[d]);
    if (days.length === 7 && new Set(days.map((d) => sched[d])).size === 1) return `Har kuni — ${sched[1]}`;
    const groups = [];
    days.forEach((d) => {
      const g = groups.find((x) => x.time === sched[d]);
      if (g) g.days.push(WEEKDAY_SHORT[d]);
      else groups.push({ time: sched[d], days: [WEEKDAY_SHORT[d]] });
    });
    return groups.map((g) => `${g.days.join(", ")} — ${g.time}`).join(" · ");
  }

  function firstScheduleTime(schedule) {
    return WEEK_ORDER.map((d) => schedule && schedule[d]).find(Boolean) || "14:00";
  }

  // Bugundan boshlab dars bor keyingi kun (14 kun ichida)
  function findNextLessonDay(lesson, fromDateStr, includeFrom) {
    if (lesson && lesson.onceDate && lesson.onceDate > addDays(fromDateStr, 14)) {
      // Bir martalik dars 14 kundan keyin bo'lsa ham ko'rsatiladi
      return { dateStr: lesson.onceDate, time: getEffectiveTime(lesson, lesson.onceDate).time };
    }
    for (let i = includeFrom ? 0 : 1; i <= 14; i++) {
      const dateStr = addDays(fromDateStr, i);
      const eff = getEffectiveTime(lesson, dateStr);
      if (eff.hasLesson) return { dateStr, time: eff.time };
    }
    return null;
  }

  // Haftalik jadval tanlagichi: kunlarni bosib tanlaysiz, har kun yonida o'z soati.
  // Tez tanlash tugmalari va "hammasiga bir xil soat" bor. Hodisalar pastda (document darajasida) ulangan.
  function renderScheduleEditor(id, lesson, fallbackTime = "14:00") {
    let sched = {};
    const isOnce = Boolean(lesson && lesson.onceDate);
    if (lesson && !isOnce) {
      if (hasWeeklySchedule(lesson)) sched = lesson.weeklySchedule;
      else WEEK_ORDER.forEach((d) => { sched[d] = lesson.defaultTime || fallbackTime; });
    }
    const firstTime = WEEK_ORDER.map((d) => sched[d]).find(Boolean) || fallbackTime;
    const onceDate = isOnce ? lesson.onceDate : getTodayISO();
    const onceTime = isOnce ? (lesson.defaultTime || fallbackTime) : fallbackTime;
    const presets = [
      { label: "Du · Chor · Ju", days: "1,3,5" },
      { label: "Se · Pay · Sha", days: "2,4,6" },
      { label: "Du – Ju", days: "1,2,3,4,5" },
      { label: "Du – Sha", days: "1,2,3,4,5,6" },
      { label: "Har kuni", days: "1,2,3,4,5,6,0" }
    ];
    return `
      <div class="sched-editor" id="${escapeHtml(id)}" data-mode="${isOnce ? "once" : "weekly"}">
        <div class="sched-mode" role="tablist">
          <button type="button" class="sched-mode-btn ${isOnce ? "" : "active"}" data-sched-mode="weekly">Har hafta</button>
          <button type="button" class="sched-mode-btn ${isOnce ? "active" : ""}" data-sched-mode="once">Faqat bir kun</button>
        </div>
        <div class="sched-once">
          <label class="sched-once-field">
            <span>Sana</span>
            <input class="input sched-once-date" type="date" value="${escapeHtml(onceDate)}" />
          </label>
          <label class="sched-once-field">
            <span>Soat</span>
            <input class="input sched-once-time" ${TIME24_ATTRS} value="${escapeHtml(onceTime)}" />
          </label>
          <div class="sched-once-quick">
            <button type="button" class="sched-preset" data-sched-once-day="0">Bugun</button>
            <button type="button" class="sched-preset" data-sched-once-day="1">Ertaga</button>
          </div>
          <p class="sched-hint">Dars faqat shu kuni bo'ladi va boshqa haftalarda takrorlanmaydi.</p>
        </div>
        <div class="sched-weekly">
        <div class="sched-label">Dars kunlari va soati (har hafta takrorlanadi)</div>
        <div class="sched-presets">
          ${presets.map((p) => `<button type="button" class="sched-preset" data-sched-preset="${p.days}">${p.label}</button>`).join("")}
          <button type="button" class="sched-preset sched-preset-clear" data-sched-preset="">Tozalash</button>
        </div>
        <div class="sched-days">
          ${WEEK_ORDER.map((d) => {
            const on = Boolean(sched[d]);
            return `
              <div class="sched-day ${on ? "on" : ""}" data-sched-day="${d}">
                <button type="button" class="sched-day-toggle" data-sched-toggle aria-pressed="${on}">
                  <span class="sched-check">${on ? "✓" : ""}</span>${UZ_WEEKDAYS[d]}
                </button>
                <input class="input sched-time" ${TIME24_ATTRS} value="${escapeHtml(sched[d] || "")}" ${on ? "" : "disabled"} aria-label="${UZ_WEEKDAYS[d]} soati" />
              </div>
            `;
          }).join("")}
        </div>
        <div class="sched-all">
          <span>Tanlangan kunlarning hammasiga:</span>
          <input class="input sched-all-time" ${TIME24_ATTRS} value="${escapeHtml(firstTime)}" aria-label="Umumiy soat" />
          <button type="button" class="btn btn-secondary btn-sm" data-sched-apply-all>Qo'llash</button>
        </div>
        </div>
      </div>
    `;
  }

  // Tanlagichdan jadvalni o'qiydi: { schedule, onceDate, time } yoki { error }
  // Haftalik: onceDate = null. Bir martalik: schedule = {}.
  function readScheduleEditor(id) {
    const root = document.getElementById(id);
    if (!root) return { error: "Jadval topilmadi." };
    if (root.dataset.mode === "once") {
      const dateInput = root.querySelector(".sched-once-date");
      const timeInput = root.querySelector(".sched-once-time");
      const onceDate = dateInput.value;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(onceDate)) {
        dateInput.focus();
        return { error: "Dars sanasini tanlang." };
      }
      const t = normalizeTime24(timeInput.value);
      if (!new RegExp(`^${TIME24_PATTERN}$`).test(t)) {
        timeInput.focus();
        return { error: "Soatni to'g'ri kiriting (masalan 14:00)." };
      }
      return { schedule: {}, onceDate, time: t };
    }
    const schedule = {};
    let error = null;
    root.querySelectorAll(".sched-day.on").forEach((row) => {
      if (error) return;
      const d = row.dataset.schedDay;
      const input = row.querySelector(".sched-time");
      const t = normalizeTime24(input.value);
      if (!new RegExp(`^${TIME24_PATTERN}$`).test(t)) {
        error = `${UZ_WEEKDAYS[Number(d)]} uchun soatni to'g'ri kiriting (masalan 14:00).`;
        input.focus();
        return;
      }
      schedule[d] = t;
    });
    if (error) return { error };
    if (!Object.keys(schedule).length) return { error: "Kamida bitta dars kunini tanlang." };
    return { schedule, onceDate: null, time: firstScheduleTime(schedule) };
  }

  // readScheduleEditor natijasidan darsning jadval maydonlari (demo rejim uchun)
  function scheduleFields(r) {
    return { weeklySchedule: r.schedule, onceDate: r.onceDate || null, defaultTime: r.time };
  }

  function setSchedDayState(row, on, fillTime) {
    row.classList.toggle("on", on);
    const btn = row.querySelector("[data-sched-toggle]");
    btn.setAttribute("aria-pressed", String(on));
    btn.querySelector(".sched-check").textContent = on ? "✓" : "";
    const input = row.querySelector(".sched-time");
    input.disabled = !on;
    if (on && !input.value) input.value = fillTime;
  }

  document.addEventListener("click", (e) => {
    const editor = e.target.closest && e.target.closest(".sched-editor");
    if (!editor) return;
    const allTime = () => normalizeTime24(editor.querySelector(".sched-all-time").value) || "14:00";

    const modeBtn = e.target.closest("[data-sched-mode]");
    if (modeBtn) {
      editor.dataset.mode = modeBtn.dataset.schedMode;
      editor.querySelectorAll("[data-sched-mode]").forEach((b) => b.classList.toggle("active", b === modeBtn));
      return;
    }
    const onceDay = e.target.closest("[data-sched-once-day]");
    if (onceDay) {
      editor.querySelector(".sched-once-date").value = addDays(getTodayISO(), Number(onceDay.dataset.schedOnceDay));
      return;
    }

    const toggle = e.target.closest("[data-sched-toggle]");
    if (toggle) {
      const row = toggle.closest(".sched-day");
      const turningOn = !row.classList.contains("on");
      setSchedDayState(row, turningOn, allTime());
      if (turningOn) row.querySelector(".sched-time").select();
      return;
    }
    const preset = e.target.closest("[data-sched-preset]");
    if (preset) {
      const days = preset.dataset.schedPreset ? preset.dataset.schedPreset.split(",") : [];
      editor.querySelectorAll(".sched-day").forEach((row) => {
        setSchedDayState(row, days.includes(row.dataset.schedDay), allTime());
      });
      return;
    }
    if (e.target.closest("[data-sched-apply-all]")) {
      const t = allTime();
      if (!new RegExp(`^${TIME24_PATTERN}$`).test(t)) {
        showToast("Soatni to'g'ri kiriting (masalan 14:00).", "error");
        return;
      }
      editor.querySelectorAll(".sched-day.on .sched-time").forEach((input) => { input.value = t; });
    }
  });

  // Dars boshlangandan keyin shuncha vaqt "Dars boshlandi" deb ko'rsatiladi, keyin ertangi darsga sanaladi
  const LESSON_LIVE_MS = 60 * 60 * 1000;

  function formatDuration(ms) {
    const totalMin = Math.max(1, Math.ceil(ms / 60000));
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    if (h === 0) return `${m} daqiqa`;
    return m === 0 ? `${h} soat` : `${h} soat ${m} daqiqa`;
  }

  // Darsgacha qancha vaqt qolganini hisoblaydi: { text, state: "upcoming" | "live" | "later" | "none" }
  function getLessonCountdown(lesson) {
    const now = Date.now();
    const today = getTodayISO();
    const startMs = (dateStr, time) => {
      const [h, m] = String(time).split(":").map(Number);
      const d = parseISODate(dateStr);
      d.setHours(h || 0, m || 0, 0, 0);
      return d.getTime();
    };
    const effToday = getEffectiveTime(lesson, today);
    if (effToday.hasLesson) {
      const ms = startMs(today, effToday.time);
      if (now < ms) return { text: `Darsgacha ${formatDuration(ms - now)} qoldi`, state: "upcoming" };
      if (now - ms < LESSON_LIVE_MS) return { text: `Dars boshlandi (soat ${effToday.time})`, state: "live" };
    }
    const next = findNextLessonDay(lesson, today, false);
    if (!next) return { text: "Yaqin kunlarda dars yo'q", state: "none" };
    const left = formatDuration(startMs(next.dateStr, next.time) - now);
    const when = next.dateStr === addDays(today, 1)
      ? `Ertaga soat ${next.time}`
      : `${formatUzWeekday(next.dateStr)}, soat ${next.time}`;
    return {
      text: `${effToday.hasLesson ? "Bugungi dars o'tdi. " : "Bugun dars yo'q. "}Keyingi dars: ${when} — ${left} qoldi`,
      state: "later"
    };
  }

  function renderCountdown(lesson) {
    const cd = getLessonCountdown(lesson);
    return `<div class="countdown" data-countdown="${escapeHtml(lesson.id)}" data-state="${cd.state}">${escapeHtml(cd.text)}</div>`;
  }

  // Sahifani qayta chizmasdan sanagichlarni yangilaydi
  function tickCountdowns() {
    document.querySelectorAll("[data-countdown]").forEach((el) => {
      const lesson = db.lessons.find((l) => l.id === el.dataset.countdown);
      if (!lesson) return;
      const cd = getLessonCountdown(lesson);
      el.textContent = cd.text;
      el.dataset.state = cd.state;
    });
    // Talabada "Keldim" tugmasi dars boshlanganda ochiladi va muddat tugaganda yopiladi
    const checkin = document.querySelector("[data-checkin]");
    const me = getCurrentUser();
    if (checkin && me && !isMutating && checkin.dataset.checkin !== checkinSignature(me)) render();
    // Davomat sahifasi ochiq turganda vaqt tugasa, o'zi yopiladi
    const attCard = document.querySelector('[data-attendance-open="true"]');
    if (attCard && !isMutating) {
      const lesson = db.lessons.find((l) => l.id === ui.teacherAttendanceLessonId);
      if (lesson && !getAttendanceWindow(lesson, ui.teacherAttendanceDate || getTodayISO()).open) render();
    }
  }

  function getAttendanceKey(lessonId, dateStr) {
    return `${lessonId}__${dateStr}`;
  }

  // Dars boshlanish vaqti (Toshkent vaqti bilan, qurilma vaqt mintaqasidan qat'i nazar)
  function lessonStartMs(dateStr, time) {
    return Date.parse(`${dateStr}T${time}:00+05:00`);
  }

  // Shu kungi davomat holati: { hasLesson, time, deadlineMs, open }. Serverdagi _attendance_time bilan bir xil qoida.
  function getAttendanceWindow(lesson, dateStr) {
    const entry = db.attendance[getAttendanceKey(lesson.id, dateStr)];
    const eff = getEffectiveTime(lesson, dateStr);
    // Dars paytida saqlangan davomatda o'sha paytdagi soat qoladi
    const savedDuringLesson = entry && Date.parse(entry.updatedAt) >= lessonStartMs(dateStr, entry.time);
    const time = savedDuringLesson ? entry.time : eff.time;
    if (!time) return { hasLesson: false, time: "", deadlineMs: 0, open: false };
    const deadlineMs = lessonStartMs(dateStr, time) + ATTENDANCE_WINDOW_MIN * 60000;
    return { hasLesson: true, time, deadlineMs, open: Date.now() <= deadlineMs };
  }

  function formatClock(ms) {
    const d = new Date(ms + 5 * 3600000);
    return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
  }

  // ==================== TALABA BELGISI ("Keldim" / "Kira olmayman") ====================
  function getRequest(lessonId, dateStr, studentId) {
    return db.requests.find((r) => r.lessonId === lessonId && r.date === dateStr && r.studentId === studentId) || null;
  }

  // Ustoz va admin ro'yxatida talaba ismi ostidagi izoh
  function renderRequestNote(req) {
    if (!req) return "";
    const at = formatClock(Date.parse(req.createdAt));
    return req.kind === "came"
      ? `<div class="req-note">"Keldim" deb belgiladi, ${at}</div>`
      : `<div class="req-note req-absent">Kira olmaydi, ${at}: ${escapeHtml(req.reason)}</div>`;
  }

  // Talabaning bugungi dars bo'yicha holati: done | early | open | closed
  function getCheckinState(student, lesson, dateStr) {
    const entry = db.attendance[getAttendanceKey(lesson.id, dateStr)];
    const status = entry && entry.records ? entry.records[student.id] : "";
    if (status) return { state: "done", status };
    const win = getAttendanceWindow(lesson, dateStr);
    if (!win.open) return { state: "closed" };
    return { state: Date.now() < lessonStartMs(dateStr, win.time) ? "early" : "open", win };
  }

  function checkinSignature(student) {
    const today = getTodayISO();
    return getStudentLessons(student)
      .filter((l) => getEffectiveTime(l, today).hasLesson)
      .map((l) => `${l.id}:${getCheckinState(student, l, today).state}`)
      .join(",");
  }

  function renderStudentCheckin(student, todayItems) {
    if (!todayItems.length) return "";
    const today = getTodayISO();
    return `
      <div class="card" data-checkin="${escapeHtml(checkinSignature(student))}">
        <div class="card-header">
          <div>
            <div class="card-title">Bugungi davomat</div>
            <div class="card-subtitle">Darsga kirgan bo'lsangiz "Keldim"ni bosing. Kira olmasangiz, sababini yozing. Yakuniy davomatni ustoz tasdiqlaydi.</div>
          </div>
        </div>
        <div class="checkin-list">
          ${todayItems.map(({ lesson, time }) => {
            const c = getCheckinState(student, lesson, today);
            const req = getRequest(lesson.id, today, student.id);
            const reqText = req ? (req.kind === "came" ? `"Keldim" deb belgiladingiz.` : `"Kira olmayman" deb yubordingiz: ${escapeHtml(req.reason)}.`) : "";
            let text = "";
            if (c.state === "done") {
              const opt = STATUS_OPTIONS.find((o) => o.value === c.status) || STATUS_OPTIONS[0];
              text = `Davomatingiz tasdiqlandi: <span class="badge ${opt.badgeClass}">${c.status === "Kelmadi" ? "Kelmadi (sababsiz)" : opt.label}</span>`;
            } else if (c.state === "closed") {
              text = `${reqText} Davomat vaqti tugagan${req ? ", ustoz hali tasdiqlamagan" : ""}.`;
            } else if (req) {
              text = `${reqText} Ustoz tasdiqlashi kutilmoqda.`;
            } else {
              text = c.state === "early" ? `"Keldim" tugmasi dars boshlanganda, soat ${c.win.time} da ochiladi.` : `Soat ${formatClock(c.win.deadlineMs)} gacha belgilang.`;
            }
            const active = c.state === "open" || c.state === "early";
            return `
              <div class="checkin-row">
                <div>
                  <strong>${escapeHtml(lessonTitle(lesson))}, soat ${escapeHtml(time)}</strong>
                  <div class="muted">${text}</div>
                </div>
                ${active ? `
                  <div class="flex-gap">
                    ${c.state === "open" && !(req && req.kind === "came") ? `<button type="button" class="btn btn-primary" data-checkin-came="${escapeHtml(lesson.id)}">Keldim</button>` : ""}
                    <button type="button" class="btn btn-secondary" data-checkin-absent="${escapeHtml(lesson.id)}">${req && req.kind === "absent" ? "Sababni o'zgartirish" : "Kira olmayman"}</button>
                  </div>
                ` : ""}
              </div>
            `;
          }).join("")}
        </div>
      </div>
    `;
  }

  // lessonIds: hisobga olinadigan darslar ro'yxati
  function computeMonthlyStatsForStudent(studentId, monthStr, lessonIds) {
    const threshold = Number(db.settings?.absenceThresholdPercent ?? 20);
    let total = 0;
    let present = 0;
    let excused = 0;
    let absent = 0;

    Object.values(db.attendance).forEach((entry) => {
      if (!entry || !entry.date || !entry.date.startsWith(monthStr)) return;
      if (!lessonIds.includes(entry.lessonId)) return;
      const status = entry.records ? entry.records[studentId] : undefined;
      if (!status) return;
      total += 1;
      if (status === "Keldi") present += 1;
      else if (status === "Sababli") excused += 1;
      else if (status === "Kelmadi") absent += 1;
    });

    const missedTotal = excused + absent;
    const missedPercent = total > 0 ? Math.round((missedTotal / total) * 1000) / 10 : 0;
    const isOverThreshold = total > 0 && missedPercent > threshold;

    return {
      total,
      present,
      excused,
      absent,
      missedTotal,
      missedPercent,
      isOverThreshold,
      threshold
    };
  }

  function getStudentAttendanceEntries(studentId, monthStr, lessonType) {
    const entries = [];
    Object.values(db.attendance).forEach((entry) => {
      if (!entry || !entry.date || !entry.date.startsWith(monthStr)) return;
      const status = entry.records ? entry.records[studentId] : undefined;
      if (!status) return;
      const lesson = db.lessons.find((l) => l.id === entry.lessonId);
      if (getLessonType(lesson) !== lessonType) return;
      entries.push({
        date: entry.date,
        time: entry.time,
        status,
        subject: lesson ? lesson.subject : "Fan",
        teacherName: lesson ? getUserName(lesson.teacherId) : "—"
      });
    });
    entries.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.time.localeCompare(b.time)));
    return entries;
  }

  // ==================== TOAST & MODAL ====================
  function showToast(message, type = "success") {
    const root = document.getElementById("toast-root");
    if (!root) return;
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.textContent = message;
    root.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3200);
  }

  function openModal(title, bodyHtml) {
    const root = document.getElementById("modal-root");
    root.innerHTML = `
      <div class="modal-backdrop" data-modal-close="backdrop">
        <div class="modal-dialog" role="dialog" aria-modal="true">
          <div class="modal-header">
            <h3>${escapeHtml(title)}</h3>
            <button type="button" class="btn btn-secondary btn-sm" data-modal-close="btn">Yopish</button>
          </div>
          <div>${bodyHtml}</div>
        </div>
      </div>
    `;
    root.querySelectorAll("[data-modal-close]").forEach((el) => {
      el.addEventListener("click", (e) => {
        if (el.dataset.modalClose === "backdrop" && e.target !== el) return;
        closeModal();
      });
    });
  }

  function closeModal() {
    const root = document.getElementById("modal-root");
    if (root) root.innerHTML = "";
  }

  // ==================== LOGIN SCREEN ====================
  function renderLogin() {
    const adminAcc = db.users.find((u) => u.role === "admin");
    const teacherAcc = db.users.find((u) => u.role === "teacher");
    const studentAcc = db.users.find((u) => u.role === "student");
    const alertStudentAcc = db.users.find((u) => u.id === "usr_s3") || studentAcc;

    return `
      <div class="auth-page">
        ${renderThemeSwitch(true)}
        <section class="auth-hero">
          <div class="brand-mark">
            <div class="brand-icon">H</div>
            <div>
              <div class="brand-title">HEMIS Davomat</div>
              <div class="brand-sub">O'quv jarayoni va davomat monitoringi</div>
            </div>
          </div>

          <div class="auth-hero-body">
            <h1>Dars jadvali va kunlik davomatning yagona elektron tizimi</h1>
            <p>Har bir rol uchun alohida kabinet: admin boshqaradi, ustoz dars soati va davomatni belgilaydi, talaba esa bugungi dars soati va oylik natijasini kuzatadi.</p>

            <div class="feature-pills">
              <div class="feature-pill">
                <span class="feature-pill-dot"></span>
                <span><strong>Har kungi tayyor jadval:</strong> ustoz faqat o'zgargan kunlar soatini yangilaydi</span>
              </div>
              <div class="feature-pill">
                <span class="feature-pill-dot"></span>
                <span><strong>Aniq davomat:</strong> Keldi, Kelmadi, Sababli holatlari sana va soati bilan</span>
              </div>
              <div class="feature-pill">
                <span class="feature-pill-dot"></span>
                <span><strong>Oylik hisob:</strong> qoldirish foizi chegaradan oshganda avtomatik qizil ogohlantirish</span>
              </div>
            </div>
          </div>

          <div class="auth-hero-note">
            ${IS_SUPABASE
              ? "Onlayn rejim faol (Supabase PostgreSQL): ma'lumotlar markaziy bazada saqlanadi va parollar shifrlangan holda tekshiriladi."
              : "Demo rejim (localStorage): ma'lumotlar faqat shu brauzerda saqlanadi. Haqiqiy ko'p foydalanuvchili rejim uchun config.js ga Supabase ma'lumotlarini kiriting."
            }
          </div>
        </section>

        <section class="auth-panel">
          <div class="auth-card">
            <h2>Tizimga kirish</h2>
            <p class="subtitle">Admin tomonidan berilgan login va parolingizni kiriting.</p>

            <form id="login-form" class="form-grid">
              <div class="field">
                <label for="login-username">Login</label>
                <input id="login-username" class="input" type="text" placeholder="Masalan: ustoz.dilshod" required autocomplete="username" />
              </div>
              <div class="field">
                <label for="login-password">Parol</label>
                <input id="login-password" class="input" type="password" placeholder="Parolni kiriting" required autocomplete="current-password" />
              </div>
              <div id="login-error" class="alert alert-danger" style="display:none;"></div>
              <button type="submit" id="login-submit-btn" class="btn btn-primary" style="width:100%;">Kirish</button>
            </form>

            ${SHOW_DEMO_HINTS && !IS_SUPABASE ? `
              <div class="demo-box">
                <div class="demo-box-header">
                  <span>Tezkor kirish (namuna hisoblar)</span>
                  <button type="button" id="reset-demo-btn" class="btn btn-secondary btn-sm">Demo tiklash</button>
                </div>
                <div class="demo-accounts">
                    ${adminAcc ? `
                      <button type="button" class="demo-btn" data-demo-login="${escapeHtml(adminAcc.login)}" data-demo-pass="${escapeHtml(adminAcc.password)}">
                        <strong>Admin — ${escapeHtml(adminAcc.fullName)}</strong>
                        <span>${escapeHtml(adminAcc.login)} / ${escapeHtml(adminAcc.password)}</span>
                      </button>
                    ` : ""}
                    ${teacherAcc ? `
                      <button type="button" class="demo-btn" data-demo-login="${escapeHtml(teacherAcc.login)}" data-demo-pass="${escapeHtml(teacherAcc.password)}">
                        <strong>Ustoz — ${escapeHtml(teacherAcc.fullName)}</strong>
                        <span>${escapeHtml(teacherAcc.login)} / ${escapeHtml(teacherAcc.password)}</span>
                      </button>
                    ` : ""}
                    ${studentAcc ? `
                      <button type="button" class="demo-btn" data-demo-login="${escapeHtml(studentAcc.login)}" data-demo-pass="${escapeHtml(studentAcc.password)}">
                        <strong>Talaba — ${escapeHtml(studentAcc.fullName)}</strong>
                        <span>${escapeHtml(studentAcc.login)} / ${escapeHtml(studentAcc.password)}</span>
                      </button>
                    ` : ""}
                    ${alertStudentAcc && alertStudentAcc.id !== studentAcc?.id ? `
                      <button type="button" class="demo-btn" data-demo-login="${escapeHtml(alertStudentAcc.login)}" data-demo-pass="${escapeHtml(alertStudentAcc.password)}">
                        <strong>Talaba (qizil chegara) — ${escapeHtml(alertStudentAcc.fullName)}</strong>
                        <span>${escapeHtml(alertStudentAcc.login)} / ${escapeHtml(alertStudentAcc.password)}</span>
                      </button>
                    ` : ""}
                </div>
              </div>
            ` : ""}
          </div>
        </section>
      </div>
    `;
  }

  // ==================== STUDENT VIEWS ====================
  function renderStudentSchedule(student) {
    const todayStr = getTodayISO();
    const lessons = getStudentLessons(student);

    if (lessons.length === 0) {
      return `
        <div class="card">
          <div class="empty-state">Sizning guruhingiz (${escapeHtml(getGroupName(student.groupId))}) uchun hozircha darslar biriktirilmagan.</div>
        </div>
      `;
    }

    // Faqat bugun dars bor fanlar
    const todayItems = lessons
      .map((l) => ({
        lesson: l,
        ...getEffectiveTime(l, todayStr)
      }))
      .filter((item) => item.hasLesson)
      .sort((a, b) => a.time.localeCompare(b.time));

    const primaryToday = todayItems[0];

    // Bugun dars bo'lmasa — eng yaqin keyingi dars
    const nextItem = primaryToday ? null : lessons
      .map((l) => ({ lesson: l, next: findNextLessonDay(l, todayStr, false) }))
      .filter((x) => x.next)
      .sort((a, b) => (a.next.dateStr + a.next.time).localeCompare(b.next.dateStr + b.next.time))[0];

    // Keyingi 14 kun (ertadan boshlab), faqat dars bor kunlar
    const upcomingRows = [];
    for (let i = 1; i <= 14; i++) {
      const dateStr = addDays(todayStr, i);
      lessons.forEach((l) => {
        const eff = getEffectiveTime(l, dateStr);
        if (eff.hasLesson) upcomingRows.push({ dateStr, lesson: l, eff });
      });
    }
    upcomingRows.sort((a, b) => (a.dateStr + a.eff.time).localeCompare(b.dateStr + b.eff.time));

    return `
      <div class="today-hero">
        <div>
          <span class="today-hero-tag">${escapeHtml(formatUzDate(todayStr))} • ${escapeHtml(formatUzWeekday(todayStr))}</span>
          ${primaryToday ? `
            <div class="today-hero-time">Bugun, soat ${escapeHtml(primaryToday.time)}</div>
            <div class="today-hero-sub">
              ${escapeHtml(lessonTitle(primaryToday.lesson))} • Ustoz: ${escapeHtml(getUserName(primaryToday.lesson.teacherId))} • Guruh: ${escapeHtml(getGroupName(student.groupId))}
            </div>
            ${renderCountdown(primaryToday.lesson)}
          ` : `
            <div class="today-hero-time">Bugun dars yo'q</div>
            <div class="today-hero-sub">
              ${nextItem
                ? `Keyingi dars: ${escapeHtml(formatUzWeekday(nextItem.next.dateStr))}, ${escapeHtml(formatUzShortDate(nextItem.next.dateStr))} — soat ${escapeHtml(nextItem.next.time)} • ${escapeHtml(lessonTitle(nextItem.lesson))}`
                : "Yaqin kunlarda dars belgilanmagan"}
            </div>
            ${nextItem ? renderCountdown(nextItem.lesson) : ""}
          `}
          <div class="today-hero-sub" style="margin-top:10px; opacity:0.9;">
            ${lessons.map((l) => `<div><strong>${escapeHtml(lessonTitle(l))}:</strong> ${escapeHtml(formatSchedule(l))}</div>`).join("")}
          </div>
        </div>
        ${todayItems.length > 1 ? `
          <div class="today-lessons-pills">
            ${todayItems.map((item) => `
              <div class="today-lesson-chip">
                <strong>Soat ${escapeHtml(item.time)}</strong>
                <span>${escapeHtml(lessonTitle(item.lesson))}</span>
                ${renderCountdown(item.lesson)}
              </div>
            `).join("")}
          </div>
        ` : ""}
      </div>

      ${renderStudentCheckin(student, todayItems)}

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Yaqin 14 kundagi darslar</div>
            <div class="card-subtitle">Faqat dars bor kunlar ko'rsatilgan. Ustoz biror kun soatini o'zgartirsa, shu yerda yangi soat ko'rinadi.</div>
          </div>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Sana</th>
                <th>Hafta kuni</th>
                <th>Fan</th>
                <th>Ustoz</th>
                <th>Boshlanish soati</th>
                <th>Izoh</th>
              </tr>
            </thead>
            <tbody>
              ${upcomingRows.length === 0 ? `
                <tr><td colspan="6" class="muted">Yaqin 14 kunda dars belgilanmagan.</td></tr>
              ` : upcomingRows.map(({ dateStr, lesson: l, eff }) => `
                <tr>
                  <td><strong>${escapeHtml(formatUzShortDate(dateStr))}</strong></td>
                  <td>${escapeHtml(formatUzWeekday(dateStr))}</td>
                  <td>${escapeHtml(lessonTitle(l))}</td>
                  <td>${escapeHtml(getUserName(l.teacherId))}</td>
                  <td><strong>${escapeHtml(eff.time)}</strong></td>
                  <td>
                    ${eff.isCustom
                      ? `<span class="badge badge-primary">Ustoz o'zgartirgan</span>`
                      : `<span class="badge badge-neutral">Jadval bo'yicha</span>`
                    }
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderStudentAttendance(student) {
    const entries = getStudentAttendanceEntries(student.id, ui.studentMonth, ui.studentLessonType);

    return `
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Mening davomatim</div>
            <div class="card-subtitle">Har bir kun uchun belgilangan davomat holati va dars soati (faqat ko'rish rejimi)</div>
          </div>
          <div class="toolbar-group">
            <div class="field">
              <label for="student-att-month">Oyni tanlang</label>
              <input id="student-att-month" class="input" type="month" value="${escapeHtml(ui.studentMonth)}" />
            </div>
          </div>
        </div>

        ${renderLessonTypeTabs("studentLessonType")}
        ${entries.length === 0 ? `
          <div class="empty-state">${escapeHtml(formatUzMonth(ui.studentMonth))} oyi uchun hozircha ${lessonTypeLabel(ui.studentLessonType).toLowerCase()} davomati qayd etilmagan.</div>
        ` : `
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Sana</th>
                  <th>Hafta kuni</th>
                  <th>Fan</th>
                  <th>Dars soati</th>
                  <th>Ustoz</th>
                  <th>Holat</th>
                </tr>
              </thead>
              <tbody>
                ${entries.map((item) => {
                  const opt = STATUS_OPTIONS.find((s) => s.value === item.status) || STATUS_OPTIONS[0];
                  return `
                    <tr>
                      <td><strong>${escapeHtml(formatUzDate(item.date))}</strong></td>
                      <td>${escapeHtml(formatUzWeekday(item.date))}</td>
                      <td>${escapeHtml(item.subject)}</td>
                      <td class="mono">${escapeHtml(item.time)}</td>
                      <td>${escapeHtml(item.teacherName)}</td>
                      <td><span class="badge ${opt.badgeClass}">${escapeHtml(item.status)}</span></td>
                    </tr>
                  `;
                }).join("")}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;
  }

  function renderStudentMonthlyReport(student) {
    const allLessons = getStudentLessons(student);
    const lessonsOfType = (type) => allLessons.filter((l) => getLessonType(l) === type);
    const statsOfType = (type) => computeMonthlyStatsForStudent(student.id, ui.studentMonth, lessonsOfType(type).map((l) => l.id));
    const stats = statsOfType(ui.studentLessonType);
    const subjects = groupLessonsBySubject(lessonsOfType(ui.studentLessonType));
    // Ogohlantirish qaysi bo'lim ochiqligidan qat'i nazar ko'rinadi
    const overTypes = LESSON_TYPES.map((t) => ({ label: t.label, s: statsOfType(t.value) })).filter((x) => x.s.isOverThreshold);

    return `
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Oylik hisob — ${escapeHtml(formatUzMonth(ui.studentMonth))}</div>
            <div class="card-subtitle">Qoldirish chegarasi: ${stats.threshold}%. Ushbu chegaradan oshganda ogohlantirish chiqadi.</div>
          </div>
          <div class="field">
            <label for="student-rep-month">Oy</label>
            <input id="student-rep-month" class="input" type="month" value="${escapeHtml(ui.studentMonth)}" />
          </div>
        </div>

        ${overTypes.map(({ label, s }) => `
          <div class="alert alert-danger" style="margin-bottom:16px;">
            <strong>Diqqat! ${label} bo'yicha qoldirish foizingiz (${s.missedPercent}%) belgilangan ${s.threshold}% chegarasidan oshgan.</strong>
            <span>Sababli: ${s.excused} • Sababsiz: ${s.absent}</span>
          </div>
        `).join("")}

        ${renderLessonTypeTabs("studentLessonType")}

        <div class="stats-grid" style="margin-bottom:20px;">
          <div class="stat-card">
            <div class="stat-label">Jami darslar</div>
            <div class="stat-value">${stats.total}</div>
            <div class="stat-note">Davomat belgilangan kunlar</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Qatnashgan (Keldi)</div>
            <div class="stat-value" style="color:var(--success);">${stats.present}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Qoldirgan (Sababli)</div>
            <div class="stat-value" style="color:var(--warning);">${stats.excused}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Qoldirgan (Sababsiz)</div>
            <div class="stat-value" style="color:var(--danger);">${stats.absent}</div>
          </div>
          <div class="stat-card ${stats.isOverThreshold ? "danger" : ""}">
            <div class="stat-label">Qoldirish foizi</div>
            <div class="stat-value">${stats.missedPercent}%</div>
            <div class="stat-note">Jami qoldirilgan: ${stats.missedTotal} ta</div>
          </div>
        </div>

        <div class="card-subtitle" style="margin-bottom:10px; font-weight:600; color:var(--text-main);">Fanlar kesimida</div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Fan</th>
                <th>Ustoz</th>
                <th>Jami</th>
                <th>Qatnashgan</th>
                <th>Sababli</th>
                <th>Sababsiz</th>
                <th>Qoldirish %</th>
              </tr>
            </thead>
            <tbody>
              ${subjects.length === 0 ? `<tr><td colspan="7" class="muted">Bu turdagi dars yo'q.</td></tr>` : subjects.map(({ lesson: l, ids }) => {
                const s = computeMonthlyStatsForStudent(student.id, ui.studentMonth, ids);
                return `
                  <tr class="${s.isOverThreshold ? "row-alert" : ""}">
                    <td><strong>${escapeHtml(l.subject)}</strong></td>
                    <td>${escapeHtml(getUserName(l.teacherId))}</td>
                    <td>${s.total}</td>
                    <td>${s.present}</td>
                    <td>${s.excused}</td>
                    <td>${s.absent}</td>
                    <td>
                      <span class="badge ${s.isOverThreshold ? "badge-danger" : "badge-neutral"}">${s.missedPercent}%</span>
                    </td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderHomeworkBadge(status) {
    const opt = HOMEWORK_OPTIONS.find((o) => o.value === status);
    return `<span class="badge ${opt ? opt.badgeClass : "badge-neutral"}">${opt ? opt.value : "Belgilanmagan"}</span>`;
  }

  function renderStudentHomework(student) {
    const items = db.assignments
      .filter((a) => a.groupId === student.groupId)
      .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
    const countOf = (status) => items.filter((a) => a.results[student.id] === status).length;

    return `
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Vazifalarim</div>
            <div class="card-subtitle">Topshirgan-topshirmaganingizni ustoz belgilaydi</div>
          </div>
        </div>
        ${items.length === 0 ? `
          <div class="empty-state">Hozircha vazifa berilmagan.</div>
        ` : `
          <div class="stats-grid" style="margin-bottom:20px;">
            <div class="stat-card"><div class="stat-label">Jami vazifalar</div><div class="stat-value">${items.length}</div></div>
            <div class="stat-card"><div class="stat-label">Topshirilgan</div><div class="stat-value" style="color:var(--success);">${countOf("Topshirdi")}</div></div>
            <div class="stat-card"><div class="stat-label">Topshirilmagan</div><div class="stat-value" style="color:var(--danger);">${countOf("Topshirmadi")}</div></div>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Vazifa</th><th>Ustoz</th><th>Topshirish sanasi</th><th>Holat</th></tr></thead>
              <tbody>
                ${items.map((a) => `
                  <tr>
                    <td><strong>${escapeHtml(a.title)}</strong>${a.description ? `<div class="muted hw-desc">${escapeHtml(a.description)}</div>` : ""}</td>
                    <td>${escapeHtml(getUserName(a.teacherId))}</td>
                    <td>${escapeHtml(formatUzDate(a.dueDate))}</td>
                    <td>${renderHomeworkBadge(a.results[student.id])}</td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;
  }

  function renderStudentDashboard(student) {
    if (ui.studentTab === "homework") return renderStudentHomework(student);
    if (ui.studentTab === "attendance") return renderStudentAttendance(student);
    if (ui.studentTab === "report") return renderStudentMonthlyReport(student);
    return renderStudentSchedule(student);
  }

  // ==================== TEACHER VIEWS ====================
  // Ma'ruza/seminar bo'limi hali tanlanmagan bo'lsa, bugungi dars turidan boshlanadi
  function ensureLessonType(lessons) {
    if (ui.teacherLessonType) return;
    const today = getTodayISO();
    ui.teacherLessonType = getLessonType(lessons.find((l) => getEffectiveTime(l, today).hasLesson) || lessons[0]);
  }

  function ensureTeacherSelections(teacher) {
    const lessons = getTeacherLessons(teacher.id);
    if (lessons.length === 0) return lessons;
    if (!lessons.some((l) => l.id === ui.teacherScheduleLessonId)) {
      ui.teacherScheduleLessonId = lessons[0].id;
    }
    ensureLessonType(lessons);
    return lessons;
  }

  function renderTeacherTodayAndSchedule(teacher) {
    const lessons = ensureTeacherSelections(teacher);
    const todayStr = getTodayISO();

    if (lessons.length === 0) {
      return `
        <div class="card">
          <div class="empty-state">${teacher.canManageGroups
            ? `Sizda hali guruh yo'q. Chap menyudagi "Guruhlarim" bo'limida yangi guruh oching.`
            : "Sizga hali birorta guruh va dars biriktirilmagan. Admin bilan bog'laning."}</div>
        </div>
      `;
    }

    const activeLesson = lessons.find((l) => l.id === ui.teacherScheduleLessonId) || lessons[0];
    const monthDates = getMonthDates(ui.teacherScheduleMonth);

    return `
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Bugungi darslar (${escapeHtml(formatUzDate(todayStr))})</div>
            <div class="card-subtitle">Har bir dars o'z jadvali bo'yicha. Istalgan darsdan to'g'ridan-to'g'ri davomatga o'ting.</div>
          </div>
        </div>

        <div class="schedule-grid">
          ${lessons
            .map((l) => ({ l, eff: getEffectiveTime(l, todayStr) }))
            .sort((a, b) => Number(b.eff.hasLesson) - Number(a.eff.hasLesson) || a.eff.time.localeCompare(b.eff.time))
            .map(({ l, eff }) => {
            const studentsCount = getStudentsByGroup(l.groupId).length;
            const savedToday = Boolean(db.attendance[getAttendanceKey(l.id, todayStr)]);
            const missedToday = !savedToday && !getAttendanceWindow(l, todayStr).open;
            const reqCount = savedToday ? 0 : db.requests.filter((r) => r.lessonId === l.id && r.date === todayStr).length;
            return `
              <div class="day-card ${eff.hasLesson ? "today" : ""}" style="${eff.hasLesson ? "" : "opacity:0.8;"}">
                <div class="day-card-top">
                  <span class="badge badge-primary">${escapeHtml(getGroupName(l.groupId))}</span>
                  ${eff.hasLesson ? `
                    <span class="badge ${savedToday ? "badge-success" : missedToday ? "badge-danger" : "badge-warning"}">
                      ${savedToday ? "Davomat saqlangan" : missedToday ? "Davomat qilinmadi" : "Kutilmoqda"}
                    </span>
                  ` : `<span class="badge badge-neutral">Bugun dars yo'q</span>`}
                </div>
                <div style="font-weight:700; font-size:15px;">${escapeHtml(lessonTitle(l))}</div>
                ${eff.hasLesson ? `<div class="day-card-time">Soat ${escapeHtml(eff.time)}</div>` : ""}
                ${renderCountdown(l)}
                <div class="muted" style="font-size:12.5px;">
                  ${studentsCount} nafar talaba • ${escapeHtml(formatSchedule(l))}${eff.isCustom ? " • bugun maxsus soat" : ""}
                </div>
                ${reqCount ? `<div class="req-note">${reqCount} nafar talaba belgi yubordi</div>` : ""}
                ${eff.hasLesson && !missedToday ? `
                  <button type="button" class="btn ${savedToday ? "btn-secondary" : "btn-primary"} btn-sm" data-go-attendance="${escapeHtml(l.id)}">
                    ${savedToday ? "Davomatni ko'rish" : "Davomat belgilash"}
                  </button>
                ` : ""}
              </div>
            `;
          }).join("")}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Dars jadvalini boshqarish</div>
            <div class="card-subtitle">Avval haftalik jadvalni belgilang: qaysi kunlari va soat nechada. Pastdagi jadvalda esa alohida bir kun uchun soatni o'zgartirish yoki qo'shimcha dars qo'shish mumkin.</div>
          </div>
          <div class="toolbar-group">
            <div class="field">
              <label for="teacher-sch-lesson">Dars / Guruh</label>
              <select id="teacher-sch-lesson" class="select">
                ${lessons.map((l) => `
                  <option value="${escapeHtml(l.id)}" ${l.id === activeLesson.id ? "selected" : ""}>
                    ${escapeHtml(getGroupName(l.groupId))} — ${escapeHtml(lessonTitle(l))}
                  </option>
                `).join("")}
              </select>
            </div>
            <div class="field">
              <label for="teacher-sch-month">Oy</label>
              <input id="teacher-sch-month" class="input" type="month" value="${escapeHtml(ui.teacherScheduleMonth)}" />
            </div>
          </div>
        </div>

        <form id="teacher-schedule-form" class="sched-form" style="margin-bottom:18px;">
          <div class="muted" style="margin-bottom:10px;">Hozirgi jadval: <strong>${escapeHtml(formatSchedule(activeLesson))}</strong></div>
          ${renderScheduleEditor("teacher-sched-editor", activeLesson)}
          <button type="submit" class="btn btn-primary" style="margin-top:12px;">Haftalik jadvalni saqlash</button>
        </form>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Sana</th>
                <th>Hafta kuni</th>
                <th>Amaldagi soat</th>
                <th>Holati</th>
                <th>Shu kun uchun soatni o'zgartirish</th>
              </tr>
            </thead>
            <tbody>
              ${monthDates.map((dateStr) => {
                const eff = getEffectiveTime(activeLesson, dateStr);
                const isToday = dateStr === todayStr;
                return `
                  <tr style="${isToday ? "background:var(--primary-soft);" : ""}">
                    <td>
                      <strong>${escapeHtml(formatUzShortDate(dateStr))}</strong>
                      ${isToday ? `<span class="badge badge-primary" style="margin-left:6px;">Bugun</span>` : ""}
                    </td>
                    <td>${escapeHtml(formatUzWeekday(dateStr))}</td>
                    <td class="mono"><strong>${eff.hasLesson ? escapeHtml(eff.time) : `<span class="muted">—</span>`}</strong></td>
                    <td>
                      ${eff.isCustom
                        ? `<span class="badge badge-primary">${getEffectiveTime({ ...activeLesson, timeOverrides: {} }, dateStr).hasLesson ? "Maxsus soat" : "Qo'shimcha dars"}</span>`
                        : eff.hasLesson
                          ? `<span class="badge badge-neutral">Jadval bo'yicha</span>`
                          : `<span class="muted" style="font-size:12.5px;">Dars yo'q</span>`
                      }
                    </td>
                    <td>
                      <div class="flex-gap">
                        <input ${TIME24_ATTRS} class="input" value="${escapeHtml(eff.time)}" data-day-time-input="${escapeHtml(dateStr)}" style="width:125px; height:32px;" />
                        <button type="button" class="btn btn-secondary btn-sm" data-save-day-time="${escapeHtml(dateStr)}">${eff.hasLesson ? "Saqlash" : "Dars qo'shish"}</button>
                        ${eff.isCustom ? `
                          <button type="button" class="btn btn-danger btn-sm" data-clear-day-time="${escapeHtml(dateStr)}">Jadvalga qaytarish</button>
                        ` : ""}
                      </div>
                    </td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function syncTeacherAttendanceDraft(lesson, dateStr) {
    const key = getAttendanceKey(lesson.id, dateStr);
    if (ui.teacherDraftKey === key) return;
    ui.teacherDraftKey = key;
    ui.teacherAttendanceEditing = false;
    const existing = db.attendance[key];
    const students = getStudentsByGroup(lesson.groupId);
    const records = {};
    students.forEach((s) => {
      // Saqlanmagan bo'lsa, hamma belgilanmagan holda turadi: ustoz har birini o'zi tasdiqlaydi
      const status = existing?.records?.[s.id];
      if (status) records[s.id] = status;
    });
    ui.teacherDraftRecords = records;
    ui.teacherAutoMarks = {};
  }

  // Ustoz va admin uchun umumiy sahifa. Admin barcha darslarni ko'radi va yopilgan davomatni ham tuzatadi.
  function renderAttendancePage(user) {
    const isAdmin = user.role === "admin";
    const allLessons = isAdmin ? db.lessons : ensureTeacherSelections(user);
    if (allLessons.length === 0) {
      return `<div class="card"><div class="empty-state">${isAdmin ? "Hali dars qo'shilmagan." : "Sizga dars biriktirilmagan."}</div></div>`;
    }
    ensureLessonType(allLessons);
    const pageTitle = isAdmin ? "Davomatni tuzatish" : "Davomat belgilash";

    const dateStr = ui.teacherAttendanceDate || getTodayISO();
    const typeName = lessonTypeLabel(ui.teacherLessonType);
    const lessons = allLessons.filter((l) => getLessonType(l) === ui.teacherLessonType);
    if (!lessons.some((l) => l.id === ui.teacherAttendanceLessonId)) {
      // Avval tanlangan kuni darsi bor guruh ochiladi
      const first = lessons.find((l) => getEffectiveTime(l, dateStr).hasLesson) || lessons[0];
      ui.teacherAttendanceLessonId = first ? first.id : "";
    }
    const lesson = lessons.find((l) => l.id === ui.teacherAttendanceLessonId);
    if (!lesson) {
      return `
        <div class="card">
          <div class="card-header"><div class="card-title">${pageTitle}</div></div>
          ${renderLessonTypeTabs("teacherLessonType")}
          <div class="empty-state">${isAdmin ? "" : "Sizda "}${typeName.toLowerCase()} darsi yo'q.</div>
        </div>
      `;
    }
    syncTeacherAttendanceDraft(lesson, dateStr);

    const students = getStudentsByGroup(lesson.groupId);
    const existing = db.attendance[getAttendanceKey(lesson.id, dateStr)];
    // "Keldim" degan talabalar oldindan "Keldi" bo'lib turadi, ustoz saqlasa tasdiqlangan bo'ladi
    if (!existing) {
      students.forEach((s) => {
        const kind = getRequest(lesson.id, dateStr, s.id)?.kind;
        if (kind === "came" && !ui.teacherDraftRecords[s.id]) {
          ui.teacherDraftRecords[s.id] = "Keldi";
          ui.teacherAutoMarks[s.id] = true;
        } else if (kind === "absent" && ui.teacherAutoMarks[s.id]) {
          // Talaba fikrini o'zgartirgan: ustoz o'zi belgilamagan bo'lsa, "Keldi" olib tashlanadi
          delete ui.teacherDraftRecords[s.id];
          delete ui.teacherAutoMarks[s.id];
        }
      });
    }
    const win = getAttendanceWindow(lesson, dateStr);
    const lessonTime = win.time || (existing ? existing.time : "");
    const adminMayEdit = isAdmin && Boolean(lessonTime) && Date.now() >= lessonStartMs(dateStr, lessonTime);
    const canEdit = (isAdmin ? adminMayEdit : win.open) && (!existing || ui.teacherAttendanceEditing);
    const closesAt = win.hasLesson ? formatClock(win.deadlineMs) : "";

    let notice = "";
    if (!win.hasLesson && !existing) {
      const next = findNextLessonDay(lesson, dateStr, false);
      notice = `<div class="alert alert-warning">Bu kuni dars yo'q.${next ? ` Keyingi dars: ${escapeHtml(formatUzShortDate(next.dateStr))}, soat ${escapeHtml(next.time)}.` : ""} Qo'shimcha dars bo'lsa, avval uni "${isAdmin ? "Guruhlar va jadval" : "Bugungi darslar"}" bo'limida jadvalga qo'shing.</div>`;
    } else if (isAdmin) {
      if (!adminMayEdit) {
        notice = `<div class="alert alert-warning">Dars hali boshlanmagan. Soat ${escapeHtml(lessonTime)} da boshlanadi.</div>`;
      } else if (!existing) {
        notice = `<div class="alert alert-warning">${win.open ? `Ustoz hali davomat qilmagan. Uning vaqti soat ${closesAt} gacha.` : "Ustoz davomat qilmagan."} Uni siz kiritishingiz mumkin.</div>`;
      } else if (canEdit) {
        notice = `<div class="alert alert-warning">O'zgartirgandan keyin "Davomatni saqlash"ni bosing.</div>`;
      } else {
        notice = `<div class="alert alert-info"><span>Davomat saqlangan. Xato bo'lsa, tuzatishingiz mumkin.</span><button type="button" id="edit-attendance-btn" class="btn btn-secondary btn-sm">Tuzatish</button></div>`;
      }
    } else if (!win.open) {
      notice = existing
        ? `<div class="alert alert-info">Davomat saqlangan va yopilgan. Uni endi o'zgartirib bo'lmaydi.</div>`
        : `<div class="alert alert-danger">Davomat qilinmagan. Vaqti soat ${closesAt} da tugagan: davomat dars boshlanganidan keyin ${ATTENDANCE_WINDOW_MIN} daqiqa ichida belgilanadi.</div>`;
    } else if (existing && !canEdit) {
      notice = `<div class="alert alert-info"><span>Davomat saqlandi. Xato bo'lsa, soat ${closesAt} gacha tuzatish mumkin.</span><button type="button" id="edit-attendance-btn" class="btn btn-secondary btn-sm">Tuzatish</button></div>`;
    } else {
      notice = `<div class="alert alert-warning">Davomat soat ${closesAt} da yopiladi. Shundan keyin belgilab bo'lmaydi.</div>`;
    }

    return `
      <div class="card" data-attendance-open="${win.open && !isAdmin}">
        <div class="card-header">
          <div>
            <div class="card-title">${pageTitle}: ${typeName}</div>
            <div class="card-subtitle">${isAdmin ? "Yopilgan davomatni tuzatish yoki ustoz unutganini kiritish" : "Ma'ruza va seminar davomati alohida yuritiladi. Dars soati jadvaldan olinadi."}</div>
          </div>
          ${existing ? `<span class="badge badge-success">Saqlangan</span>` : `<span class="badge badge-warning">Saqlanmagan</span>`}
        </div>

        ${renderLessonTypeTabs("teacherLessonType")}

        <div class="toolbar" style="margin-bottom:18px;">
          <div class="toolbar-group">
            <div class="field">
              <label for="att-lesson-select">Dars va guruh</label>
              <select id="att-lesson-select" class="select">
                ${lessons.map((l) => `
                  <option value="${escapeHtml(l.id)}" ${l.id === lesson.id ? "selected" : ""}>
                    ${escapeHtml(getGroupName(l.groupId))} — ${escapeHtml(l.subject)}${l.onceDate ? ` (${escapeHtml(formatUzShortDate(l.onceDate))})` : ""}
                  </option>
                `).join("")}
              </select>
            </div>
            <div class="field">
              <label for="att-date-input">Sana</label>
              <input id="att-date-input" class="input" type="date" value="${escapeHtml(dateStr)}" />
            </div>
            <div class="field">
              <label for="att-time-view">Dars soati</label>
              <input id="att-time-view" class="input" type="text" value="${escapeHtml(lessonTime || "—")}" readonly />
            </div>
          </div>

          ${canEdit && students.length ? `
            <div class="flex-gap">
              <button type="button" id="mark-all-present-btn" class="btn btn-secondary">Qolganlarini "Keldi" qilish</button>
              <button type="button" id="save-attendance-btn" class="btn btn-primary">Davomatni saqlash</button>
            </div>
          ` : ""}
        </div>

        <div style="margin-bottom:16px;">${notice}</div>

        ${!canEdit && !existing ? "" : students.length === 0 ? `
          <div class="empty-state">Bu guruhda hozircha talabalar yo'q.</div>
        ` : `
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Talaba F.I.Sh.</th>
                  <th>Login</th>
                  <th>Holat</th>
                </tr>
              </thead>
              <tbody>
                ${students.map((st, idx) => {
                  const currentStatus = ui.teacherDraftRecords[st.id];
                  const savedStatus = existing ? existing.records[st.id] : "";
                  const savedOpt = STATUS_OPTIONS.find((o) => o.value === savedStatus);
                  return `
                    <tr>
                      <td>${idx + 1}</td>
                      <td><strong>${escapeHtml(st.fullName)}</strong>${renderRequestNote(getRequest(lesson.id, dateStr, st.id))}</td>
                      <td class="mono muted">${escapeHtml(st.login)}</td>
                      <td>
                        ${canEdit ? `
                          <div class="status-group">
                            ${STATUS_OPTIONS.map((opt) => `
                              <button
                                type="button"
                                class="status-btn ${currentStatus === opt.value ? opt.btnClass : ""}"
                                data-student-status="${escapeHtml(st.id)}"
                                data-status-value="${opt.value}"
                              >${opt.label}</button>
                            `).join("")}
                          </div>
                        ` : savedOpt
                          ? `<span class="badge ${savedOpt.badgeClass}">${savedOpt.label}</span>`
                          : `<span class="badge badge-neutral">Belgilanmagan</span>`}
                      </td>
                    </tr>
                  `;
                }).join("")}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;
  }

  function renderTeacherReport(teacher) {
    const allLessons = ensureTeacherSelections(teacher);
    if (allLessons.length === 0) {
      return `<div class="card"><div class="empty-state">Sizga dars biriktirilmagan.</div></div>`;
    }

    const typeName = lessonTypeLabel(ui.teacherLessonType);
    const subjects = groupLessonsBySubject(allLessons.filter((l) => getLessonType(l) === ui.teacherLessonType));
    const selected = subjects.find((x) => x.key === ui.teacherReportKey) || subjects[0];
    if (!selected) {
      return `
        <div class="card">
          <div class="card-header"><div class="card-title">Guruh oylik hisobi</div></div>
          ${renderLessonTypeTabs("teacherLessonType")}
          <div class="empty-state">Sizda ${typeName.toLowerCase()} darsi yo'q.</div>
        </div>
      `;
    }
    const lesson = selected.lesson;
    const students = getStudentsByGroup(lesson.groupId);
    const threshold = Number(db.settings?.absenceThresholdPercent ?? 20);

    const rows = students.map((st) => ({
      student: st,
      stats: computeMonthlyStatsForStudent(st.id, ui.teacherReportMonth, selected.ids)
    }));
    const flaggedCount = rows.filter((r) => r.stats.isOverThreshold).length;

    return `
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Guruh oylik hisobi: ${escapeHtml(getGroupName(lesson.groupId))}, ${typeName.toLowerCase()}</div>
            <div class="card-subtitle">Fan: ${escapeHtml(lesson.subject)} • Chegara: ${threshold}% (oshgan talabalar qizil rangda ajratiladi)</div>
          </div>
          <div class="toolbar-group">
            <div class="field">
              <label for="rep-lesson-select">Dars / Guruh</label>
              <select id="rep-lesson-select" class="select">
                ${subjects.map(({ key, lesson: l }) => `
                  <option value="${escapeHtml(key)}" ${key === selected.key ? "selected" : ""}>
                    ${escapeHtml(getGroupName(l.groupId))} — ${escapeHtml(l.subject)}
                  </option>
                `).join("")}
              </select>
            </div>
            <div class="field">
              <label for="rep-month-input">Oy</label>
              <input id="rep-month-input" class="input" type="month" value="${escapeHtml(ui.teacherReportMonth)}" />
            </div>
          </div>
        </div>

        ${renderLessonTypeTabs("teacherLessonType")}

        ${flaggedCount > 0 ? `
          <div class="alert alert-danger" style="margin-bottom:16px;">
            <strong>${flaggedCount} nafar talaba belgilangan ${threshold}% qoldirish chegarasidan oshgan.</strong>
          </div>
        ` : ""}

        ${rows.length === 0 ? `
          <div class="empty-state">Guruhda talabalar topilmadi.</div>
        ` : `
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Talaba</th>
                  <th>Jami dars</th>
                  <th>Qatnashgan</th>
                  <th>Sababli</th>
                  <th>Sababsiz</th>
                  <th>Jami qoldirgan</th>
                  <th>Qoldirish %</th>
                  <th>Holat</th>
                </tr>
              </thead>
              <tbody>
                ${rows.map(({ student, stats }, idx) => `
                  <tr class="${stats.isOverThreshold ? "row-alert" : ""}">
                    <td>${idx + 1}</td>
                    <td><strong>${escapeHtml(student.fullName)}</strong></td>
                    <td>${stats.total}</td>
                    <td>${stats.present}</td>
                    <td>${stats.excused}</td>
                    <td>${stats.absent}</td>
                    <td><strong>${stats.missedTotal}</strong></td>
                    <td><strong>${stats.missedPercent}%</strong></td>
                    <td>
                      ${stats.isOverThreshold
                        ? `<span class="badge badge-danger">Chegaradan oshgan</span>`
                        : `<span class="badge badge-success">Me'yorda</span>`
                      }
                    </td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;
  }

  function getTeacherGroupIds(teacherId) {
    return [...new Set(getTeacherLessons(teacherId).map((l) => l.groupId))];
  }

  function renderTeacherHomework(teacher) {
    const groups = getTeacherGroupIds(teacher.id)
      .map((id) => db.groups.find((g) => g.id === id))
      .filter(Boolean)
      .sort((a, b) => a.name.localeCompare(b.name, "uz"));
    if (groups.length === 0) {
      return `<div class="card"><div class="empty-state">Sizga guruh biriktirilmagan.</div></div>`;
    }
    if (!groups.some((g) => g.id === ui.teacherHomeworkGroupId)) ui.teacherHomeworkGroupId = groups[0].id;
    const groupId = ui.teacherHomeworkGroupId;
    const students = getStudentsByGroup(groupId);
    const items = db.assignments
      .filter((a) => a.teacherId === teacher.id && a.groupId === groupId)
      .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
    const open = items.find((a) => a.id === ui.teacherHomeworkId);
    const countOf = (a, status) => students.filter((s) => a.results[s.id] === status).length;

    return `
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Yangi vazifa berish</div>
            <div class="card-subtitle">Vazifa tanlangan guruh talabalarining kabinetida ko'rinadi</div>
          </div>
          <div class="field">
            <label for="hw-group">Guruh</label>
            <select id="hw-group" class="select">
              ${groups.map((g) => `<option value="${escapeHtml(g.id)}" ${g.id === groupId ? "selected" : ""}>${escapeHtml(g.name)}</option>`).join("")}
            </select>
          </div>
        </div>
        <form id="hw-create-form" class="form-grid hw-form">
          <div class="field">
            <label for="hw-title">Vazifa nomi</label>
            <input id="hw-title" class="input" type="text" maxlength="200" placeholder="Masalan: Unit 3, 5-mashq" required />
          </div>
          <div class="field">
            <label for="hw-desc">Izoh</label>
            <input id="hw-desc" class="input" type="text" maxlength="2000" placeholder="Ixtiyoriy" />
          </div>
          <div class="field">
            <label for="hw-due">Topshirish sanasi</label>
            <input id="hw-due" class="input" type="date" value="${addDays(getTodayISO(), 1)}" required />
          </div>
          <button type="submit" class="btn btn-primary">Vazifa berish</button>
        </form>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Berilgan vazifalar: ${escapeHtml(getGroupName(groupId))}</div>
            <div class="card-subtitle">"Belgilash"ni bosib, kim topshirgan-topshirmaganini belgilang</div>
          </div>
        </div>
        ${items.length === 0 ? `<div class="empty-state">Bu guruhga hali vazifa berilmagan.</div>` : `
          <div class="table-wrap">
            <table>
              <thead><tr><th>Vazifa</th><th>Topshirish sanasi</th><th>Topshirdi</th><th>Topshirmadi</th><th>Belgilanmagan</th><th>Amallar</th></tr></thead>
              <tbody>
                ${items.map((a) => {
                  const done = countOf(a, "Topshirdi");
                  const missed = countOf(a, "Topshirmadi");
                  return `
                    <tr>
                      <td><strong>${escapeHtml(a.title)}</strong>${a.description ? `<div class="muted hw-desc">${escapeHtml(a.description)}</div>` : ""}</td>
                      <td>${escapeHtml(formatUzDate(a.dueDate))}</td>
                      <td>${done}</td>
                      <td>${missed}</td>
                      <td>${students.length - done - missed}</td>
                      <td>
                        <div class="flex-gap">
                          <button type="button" class="btn ${open === a ? "btn-secondary" : "btn-primary"} btn-sm" data-hw-open="${escapeHtml(a.id)}">${open === a ? "Yopish" : "Belgilash"}</button>
                          <button type="button" class="btn btn-danger btn-sm" data-hw-delete="${escapeHtml(a.id)}">O'chirish</button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join("")}
              </tbody>
            </table>
          </div>
        `}
      </div>

      ${open ? `
        <div class="card" id="hw-mark-card">
          <div class="card-header">
            <div>
              <div class="card-title">${escapeHtml(open.title)}</div>
              <div class="card-subtitle">Topshirish sanasi: ${escapeHtml(formatUzDate(open.dueDate))}</div>
            </div>
            ${students.length ? `
              <div class="flex-gap">
                <button type="button" id="hw-all-done" class="btn btn-secondary">Hammasini "Topshirdi" qilish</button>
                <button type="button" id="hw-save" class="btn btn-primary">Saqlash</button>
              </div>
            ` : ""}
          </div>
          ${students.length === 0 ? `<div class="empty-state">Bu guruhda hozircha talabalar yo'q.</div>` : `
            <div class="table-wrap">
              <table>
                <thead><tr><th>#</th><th>Talaba F.I.Sh.</th><th>Holat</th></tr></thead>
                <tbody>
                  ${students.map((st, idx) => `
                    <tr>
                      <td>${idx + 1}</td>
                      <td><strong>${escapeHtml(st.fullName)}</strong></td>
                      <td>
                        <div class="status-group">
                          ${HOMEWORK_OPTIONS.map((opt) => `
                            <button type="button" class="status-btn ${ui.teacherHomeworkDraft[st.id] === opt.value ? opt.btnClass : ""}" data-hw-student="${escapeHtml(st.id)}" data-hw-value="${opt.value}">${opt.value}</button>
                          `).join("")}
                        </div>
                      </td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>
          `}
        </div>
      ` : ""}

      ${items.length && students.length ? `
        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">Talabalar bo'yicha nazorat</div>
              <div class="card-subtitle">Shu guruhga berilgan barcha vazifalar hisobi</div>
            </div>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>#</th><th>Talaba</th><th>Jami vazifa</th><th>Topshirgan</th><th>Topshirmagan</th><th>Belgilanmagan</th></tr></thead>
              <tbody>
                ${students.map((st, idx) => {
                  const done = items.filter((a) => a.results[st.id] === "Topshirdi").length;
                  const missed = items.filter((a) => a.results[st.id] === "Topshirmadi").length;
                  return `
                    <tr>
                      <td>${idx + 1}</td>
                      <td><strong>${escapeHtml(st.fullName)}</strong></td>
                      <td>${items.length}</td>
                      <td>${done}</td>
                      <td>${missed ? `<span class="badge badge-danger">${missed}</span>` : "0"}</td>
                      <td>${items.length - done - missed}</td>
                    </tr>
                  `;
                }).join("")}
              </tbody>
            </table>
          </div>
        </div>
      ` : ""}
    `;
  }

  function renderTeacherGroups(teacher) {
    const groupIds = getTeacherGroupIds(teacher.id);
    const groups = groupIds
      .map((id) => db.groups.find((g) => g.id === id))
      .filter(Boolean)
      .sort((a, b) => a.name.localeCompare(b.name, "uz"));
    const ungrouped = db.users
      .filter((u) => u.role === "student" && !u.groupId)
      .sort((a, b) => a.fullName.localeCompare(b.fullName, "uz"));

    return `
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Yangi guruh ochish</div>
            <div class="card-subtitle">Guruh ochilganda siz unga shu fan bo'yicha avtomatik biriktirilasiz. Dars soatini keyin "Bugungi darslar" bo'limida o'zgartirasiz.</div>
          </div>
        </div>
        <form id="teacher-create-group-form" class="form-grid" style="grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); align-items:end;">
          <div class="field">
            <label for="tcg-name">Guruh nomi</label>
            <input id="tcg-name" class="input" type="text" placeholder="Masalan: Ingliz-2" required />
          </div>
          <div class="field">
            <label for="tcg-desc">Izoh</label>
            <input id="tcg-desc" class="input" type="text" placeholder="Ixtiyoriy" />
          </div>
          <div class="field">
            <label for="tcg-subject">Fan nomi</label>
            <input id="tcg-subject" class="input" type="text" placeholder="Masalan: Ingliz tili" required />
          </div>
          <div class="field">
            <label for="tcg-type">Dars turi</label>
            ${renderLessonTypeSelect("tcg-type", "lecture")}
          </div>
          <div style="grid-column:1 / -1;">
            ${renderScheduleEditor("tcg-sched", null)}
          </div>
          <button type="submit" class="btn btn-primary">Guruh ochish</button>
        </form>
      </div>

      ${groups.length === 0 ? `
        <div class="card"><div class="empty-state">Sizda hali guruh yo'q. Yuqorida yangi guruh oching.</div></div>
      ` : groups.map((g) => {
        const students = getStudentsByGroup(g.id);
        const otherGroups = groups.filter((x) => x.id !== g.id);
        return `
          <div class="card">
            <div class="card-header">
              <div>
                <div class="card-title">${escapeHtml(g.name)} <span class="badge badge-neutral" style="margin-left:6px;">${students.length} nafar talaba</span></div>
                <div class="card-subtitle">${escapeHtml(g.description || "Izoh yo'q")}</div>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" data-teacher-edit-group="${escapeHtml(g.id)}">Nomini tahrirlash</button>
            </div>

            <div class="table-wrap" style="margin-bottom:16px;">
              <table>
                <thead>
                  <tr><th>F.I.Sh.</th><th>Login</th><th>Amallar</th></tr>
                </thead>
                <tbody>
                  ${students.length === 0 ? `
                    <tr><td colspan="3" class="muted">Guruhda hali talaba yo'q.</td></tr>
                  ` : students.map((s) => `
                    <tr>
                      <td><strong>${escapeHtml(s.fullName)}</strong></td>
                      <td class="mono">${escapeHtml(s.login)}</td>
                      <td>
                        <div class="flex-gap">
                          ${otherGroups.length ? `
                            <select class="select" data-move-student-select="${escapeHtml(s.id)}" style="height:32px; width:auto;">
                              <option value="">Boshqa guruhga o'tkazish...</option>
                              ${otherGroups.map((og) => `<option value="${escapeHtml(og.id)}">${escapeHtml(og.name)}</option>`).join("")}
                            </select>
                          ` : ""}
                          <button type="button" class="btn btn-danger btn-sm" data-remove-student="${escapeHtml(s.id)}">Guruhdan chiqarish</button>
                        </div>
                      </td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>

            <form class="form-grid" data-add-student-form="${escapeHtml(g.id)}" style="grid-template-columns:repeat(auto-fit, minmax(170px, 1fr)); align-items:end;">
              <div class="field">
                <label>Yangi talaba F.I.Sh.</label>
                <input class="input" type="text" name="fullName" placeholder="Masalan: Aliyev Vali" required />
              </div>
              <div class="field">
                <label>Login</label>
                <input class="input" type="text" name="login" placeholder="Masalan: vali.aliyev" required />
              </div>
              <div class="field">
                <label>Vaqtinchalik parol (kamida ${MIN_PASSWORD_LENGTH} belgi)</label>
                <input class="input" type="text" name="password" required minlength="${MIN_PASSWORD_LENGTH}" />
              </div>
              <button type="submit" class="btn btn-primary">Talaba qo'shish</button>
            </form>

            ${ungrouped.length ? `
              <form class="flex-gap" data-attach-student-form="${escapeHtml(g.id)}" style="margin-top:12px;">
                <select class="select" name="studentId" style="width:auto; min-width:220px;">
                  ${ungrouped.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.fullName)} (${escapeHtml(s.login)})</option>`).join("")}
                </select>
                <button type="submit" class="btn btn-secondary btn-sm">Guruhsiz talabani shu guruhga qo'shish</button>
              </form>
            ` : ""}
          </div>
        `;
      }).join("")}
    `;
  }

  function renderTeacherDashboard(teacher) {
    if (ui.teacherTab === "attendance") return renderAttendancePage(teacher);
    if (ui.teacherTab === "report") return renderTeacherReport(teacher);
    if (ui.teacherTab === "homework") return renderTeacherHomework(teacher);
    if (ui.teacherTab === "groups" && teacher.canManageGroups) return renderTeacherGroups(teacher);
    return renderTeacherTodayAndSchedule(teacher);
  }

  // ==================== ADMIN VIEWS ====================
  function getFilteredAdminUsers() {
    const query = ui.adminSearch.trim().toLowerCase();
    return db.users.filter((u) => {
      if (ui.adminRoleFilter !== "all" && u.role !== ui.adminRoleFilter) return false;
      if (!query) return true;
      return (
        u.fullName.toLowerCase().includes(query) ||
        u.login.toLowerCase().includes(query) ||
        getGroupName(u.groupId).toLowerCase().includes(query)
      );
    });
  }

  function renderAdminUserRows(filteredUsers, admin) {
    if (filteredUsers.length === 0) {
      return `<tr><td colspan="6" class="empty-state">Mos foydalanuvchi topilmadi.</td></tr>`;
    }
    return filteredUsers.map((u) => `
      <tr>
        <td><strong>${escapeHtml(u.fullName)}</strong></td>
        <td>
          <span class="badge ${u.role === "admin" ? "badge-primary" : u.role === "teacher" ? "badge-success" : "badge-neutral"}">
            ${ROLE_LABELS[u.role]}
          </span>
        </td>
        <td>${u.role === "student"
          ? (u.groupId ? escapeHtml(getGroupName(u.groupId)) : `<span class="badge badge-warning">Guruhsiz</span>`)
          : u.role === "teacher"
            ? (escapeHtml([...new Set(getTeacherLessons(u.id).map((l) => getGroupName(l.groupId)))].join(", ")) || "—")
            : "—"}</td>
        <td class="mono">${escapeHtml(u.login)}</td>
        <td class="mono muted">${IS_SUPABASE ? "••••••" : escapeHtml(u.password)}</td>
        <td>
          <div class="flex-gap">
            <button type="button" class="btn btn-secondary btn-sm" data-edit-user="${escapeHtml(u.id)}">Tahrirlash</button>
            <button type="button" class="btn btn-secondary btn-sm" data-change-password="${escapeHtml(u.id)}">Parolni almashtirish</button>
            ${u.id !== admin.id ? `
              <button type="button" class="btn btn-danger btn-sm" data-delete-user="${escapeHtml(u.id)}">O'chirish</button>
            ` : `<span class="muted" style="font-size:12px;">Joriy hisob</span>`}
          </div>
        </td>
      </tr>
    `).join("");
  }

  function renderAdminUsers(admin) {
    const filteredUsers = getFilteredAdminUsers();

    return `
      <div class="stats-grid">
        <div class="stat-card">
          <div class="stat-label">Jami foydalanuvchilar</div>
          <div class="stat-value">${db.users.length}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Ustozlar</div>
          <div class="stat-value">${db.users.filter((u) => u.role === "teacher").length}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Talabalar</div>
          <div class="stat-value">${db.users.filter((u) => u.role === "student").length}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Guruhlar</div>
          <div class="stat-value">${db.groups.length}</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Yangi foydalanuvchi qo'shish</div>
            <div class="card-subtitle">Har bir ustoz va talabaga alohida login va parol bering</div>
          </div>
        </div>

        <form id="admin-add-user-form" class="form-grid">
          <div class="form-row">
            <div class="field">
              <label for="new-user-role">Rol</label>
              <select id="new-user-role" class="select">
                <option value="student">Talaba</option>
                <option value="teacher">Ustoz</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div class="field">
              <label for="new-user-name">F.I.Sh.</label>
              <input id="new-user-name" class="input" type="text" placeholder="Masalan: Alisher Valiyev" required />
            </div>
            <div class="field" id="new-user-group-wrap">
              <label for="new-user-group">Guruh (talaba uchun)</label>
              <select id="new-user-group" class="select">
                ${db.groups.map((g) => `<option value="${escapeHtml(g.id)}">${escapeHtml(g.name)}</option>`).join("")}
              </select>
            </div>
            <div class="field">
              <label for="new-user-login">Login</label>
              <input id="new-user-login" class="input" type="text" placeholder="Masalan: talaba.alisher" required />
            </div>
            <div class="field">
              <label for="new-user-pass">Parol</label>
              <input id="new-user-pass" class="input" type="text" placeholder="Kamida 3 belgi" required />
            </div>
          </div>
          <div>
            <button type="submit" class="btn btn-primary">Foydalanuvchi qo'shish</button>
          </div>
        </form>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Foydalanuvchilar ro'yxati</div>
            <div class="card-subtitle">Parolni almashtirish yoki foydalanuvchini boshqarish</div>
          </div>
          <div class="toolbar-group">
            <div class="field">
              <label for="admin-role-filter">Rol bo'yicha</label>
              <select id="admin-role-filter" class="select">
                <option value="all" ${ui.adminRoleFilter === "all" ? "selected" : ""}>Barchasi</option>
                <option value="teacher" ${ui.adminRoleFilter === "teacher" ? "selected" : ""}>Ustozlar</option>
                <option value="student" ${ui.adminRoleFilter === "student" ? "selected" : ""}>Talabalar</option>
                <option value="admin" ${ui.adminRoleFilter === "admin" ? "selected" : ""}>Adminlar</option>
              </select>
            </div>
            <div class="field">
              <label for="admin-user-search">Qidirish</label>
              <input id="admin-user-search" class="input" type="search" placeholder="Ism, login yoki guruh..." value="${escapeHtml(ui.adminSearch)}" />
            </div>
          </div>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>F.I.Sh.</th>
                <th>Rol</th>
                <th>Guruh</th>
                <th>Login</th>
                <th>Parol</th>
                <th>Amallar</th>
              </tr>
            </thead>
            <tbody id="admin-users-tbody">
              ${renderAdminUserRows(filteredUsers, admin)}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderAdminScheduleAndGroups() {
    const teachers = db.users.filter((u) => u.role === "teacher");
    const threshold = Number(db.settings?.absenceThresholdPercent ?? 20);

    return `
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Guruhlar va Tizim sozlamalari</div>
            <div class="card-subtitle">Yangi guruh yarating yoki qoldirish foizi chegarasini belgilang</div>
          </div>
          ${!IS_SUPABASE ? `<button type="button" id="admin-reset-demo-btn" class="btn btn-secondary btn-sm">Demo ma'lumotlarni tiklash</button>` : `<span class="badge badge-success">Supabase ulangan</span>`}
        </div>

        <div class="form-row" style="margin-bottom:16px;">
          <form id="admin-add-group-form" class="flex-gap" style="align-items:flex-end;">
            <div class="field" style="flex:1; min-width:140px;">
              <label for="new-group-name">Yangi guruh nomi</label>
              <input id="new-group-name" class="input" type="text" placeholder="Masalan: KI-301" required />
            </div>
            <div class="field" style="flex:1.4; min-width:170px;">
              <label for="new-group-desc">Yo'nalish / izoh</label>
              <input id="new-group-desc" class="input" type="text" placeholder="Masalan: Dasturiy injiniring" />
            </div>
            <button type="submit" class="btn btn-primary">Guruh qo'shish</button>
          </form>

          <form id="admin-threshold-form" class="flex-gap" style="align-items:flex-end;">
            <div class="field" style="flex:1; min-width:160px;">
              <label for="threshold-input">Qoldirish chegarasi (%)</label>
              <input id="threshold-input" class="input" type="number" min="1" max="100" value="${threshold}" required />
            </div>
            <button type="submit" class="btn btn-secondary">Chegarani saqlash</button>
          </form>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Guruh</th>
                <th>Izoh</th>
                <th>Talabalar soni</th>
                <th>Biriktirilgan darslar</th>
                <th>Amal</th>
              </tr>
            </thead>
            <tbody>
              ${db.groups.map((g) => {
                const stCount = getStudentsByGroup(g.id).length;
                const lesCount = db.lessons.filter((l) => l.groupId === g.id).length;
                return `
                  <tr>
                    <td><strong>${escapeHtml(g.name)}</strong></td>
                    <td>${escapeHtml(g.description || "—")}</td>
                    <td>${stCount}</td>
                    <td>${lesCount}</td>
                    <td>
                      <div class="flex-gap">
                        <button type="button" class="btn btn-secondary btn-sm" data-edit-group="${escapeHtml(g.id)}">Tahrirlash</button>
                        <button type="button" class="btn btn-danger btn-sm" data-delete-group="${escapeHtml(g.id)}">O'chirish</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Dars jadvalini boshqarish</div>
            <div class="card-subtitle">Fan, guruh va ustozni tanlang, so'ng dars kunlari va har kun soatini belgilang.</div>
          </div>
        </div>

        <form id="admin-add-lesson-form" class="form-row" style="margin-bottom:18px; align-items:flex-end;">
          <div class="field">
            <label for="new-lesson-subject">Fan nomi</label>
            <input id="new-lesson-subject" class="input" type="text" placeholder="Masalan: Sun'iy intellekt" required />
          </div>
          <div class="field">
            <label for="new-lesson-type">Dars turi</label>
            ${renderLessonTypeSelect("new-lesson-type", "lecture")}
          </div>
          <div class="field">
            <label for="new-lesson-group">Guruh</label>
            <select id="new-lesson-group" class="select">
              ${db.groups.map((g) => `<option value="${escapeHtml(g.id)}">${escapeHtml(g.name)}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label for="new-lesson-teacher">Ustoz</label>
            <select id="new-lesson-teacher" class="select">
              ${teachers.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.fullName)}</option>`).join("")}
            </select>
          </div>
          <div style="grid-column:1 / -1;">
            ${renderScheduleEditor("new-lesson-sched", null)}
          </div>
          <div>
            <button type="submit" class="btn btn-primary" style="width:100%;">Dars qo'shish</button>
          </div>
        </form>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Fan</th>
                <th>Guruh</th>
                <th>Ustoz</th>
                <th>Haftalik jadval</th>
                <th>Alohida o'zgartirilgan kunlar</th>
                <th>Amallar</th>
              </tr>
            </thead>
            <tbody>
              ${db.lessons.map((l) => {
                const overrideEntries = Object.entries(l.timeOverrides || {}).sort((a, b) => a[0].localeCompare(b[0]));
                return `
                  <tr>
                    <td><strong>${escapeHtml(lessonTitle(l))}</strong></td>
                    <td><span class="badge badge-primary">${escapeHtml(getGroupName(l.groupId))}</span></td>
                    <td>${escapeHtml(getUserName(l.teacherId))}</td>
                    <td><strong>${escapeHtml(formatSchedule(l))}</strong></td>
                    <td>
                      ${overrideEntries.length === 0
                        ? `<span class="muted">Yo'q</span>`
                        : overrideEntries.map(([d, t]) => `<span class="badge badge-neutral" style="margin:2px;">${escapeHtml(formatUzShortDate(d))}: ${escapeHtml(t)}</span>`).join("")
                      }
                    </td>
                    <td>
                      <div class="flex-gap">
                        <button type="button" class="btn btn-secondary btn-sm" data-edit-lesson-time="${escapeHtml(l.id)}">Soatni tahrirlash</button>
                        <button type="button" class="btn btn-danger btn-sm" data-delete-lesson="${escapeHtml(l.id)}">O'chirish</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderAdminDashboard(admin) {
    if (ui.adminTab === "schedule") return renderAdminScheduleAndGroups();
    if (ui.adminTab === "attendance") return renderAttendancePage(admin);
    return renderAdminUsers(admin);
  }

  // ==================== SHELL ====================
  function getNavItems(user) {
    const role = user.role;
    if (role === "student") {
      return [
        { id: "schedule", label: "Jadval", tabKey: "studentTab" },
        { id: "attendance", label: "Mening davomatim", tabKey: "studentTab" },
        { id: "report", label: "Oylik hisob", tabKey: "studentTab" },
        { id: "homework", label: "Vazifalar", tabKey: "studentTab" }
      ];
    }
    if (role === "teacher") {
      return [
        { id: "today", label: "Bugungi darslar", tabKey: "teacherTab" },
        { id: "attendance", label: "Davomat belgilash", tabKey: "teacherTab" },
        { id: "report", label: "Guruh hisobi", tabKey: "teacherTab" },
        { id: "homework", label: "Vazifalar", tabKey: "teacherTab" },
        ...(user.canManageGroups ? [{ id: "groups", label: "Guruhlarim", tabKey: "teacherTab" }] : [])
      ];
    }
    return [
      { id: "users", label: "Foydalanuvchilar", tabKey: "adminTab" },
      { id: "schedule", label: "Guruhlar va jadval", tabKey: "adminTab" },
      { id: "attendance", label: "Davomatni tuzatish", tabKey: "adminTab" }
    ];
  }

  function renderAppShell(user) {
    const navItems = getNavItems(user);
    const activeTabId = user.role === "student" ? ui.studentTab : user.role === "teacher" ? ui.teacherTab : ui.adminTab;
    const activeNav = navItems.find((n) => n.id === activeTabId) || navItems[0];

    let mainHtml = "";
    if (user.role === "student") mainHtml = renderStudentDashboard(user);
    else if (user.role === "teacher") mainHtml = renderTeacherDashboard(user);
    else mainHtml = renderAdminDashboard(user);

    return `
      <div class="shell">
        <aside class="sidebar ${ui.sidebarOpen ? "open" : ""}">
          <div class="sidebar-brand">
            <div class="brand-icon">H</div>
            <div>
              <div class="brand-title" style="font-size:16px;">HEMIS Davomat</div>
              <div class="brand-sub">${ROLE_LABELS[user.role]} kabineti</div>
            </div>
          </div>

          <nav class="sidebar-nav">
            ${navItems.map((item) => `
              <button
                type="button"
                class="nav-item ${item.id === activeTabId ? "active" : ""}"
                data-nav-tab="${item.tabKey}"
                data-nav-id="${item.id}"
              >
                <span>${escapeHtml(item.label)}</span>
              </button>
            `).join("")}
          </nav>

          <div class="sidebar-footer">
            <div class="user-chip">
              <div class="user-chip-name">${escapeHtml(user.fullName)}</div>
              <div class="user-chip-meta">
                ${ROLE_LABELS[user.role]}${user.role === "student" ? ` • ${escapeHtml(getGroupName(user.groupId))}` : ""}
              </div>
            </div>
            <button type="button" id="own-pass-btn" class="btn btn-ghost-dark" style="width:100%; margin-bottom:8px;">Parolni almashtirish</button>
            <button type="button" id="logout-btn" class="btn btn-ghost-dark" style="width:100%;">Chiqish</button>
          </div>
        </aside>

        <div class="main-area">
          <header class="topbar">
            <div class="topbar-left">
              <button type="button" id="mobile-menu-btn" class="mobile-menu-btn">Menyu</button>
              <div class="page-title">${escapeHtml(activeNav.label)}</div>
            </div>
            <div class="topbar-right">
              ${IS_SUPABASE ? `<button type="button" id="refresh-data-btn" class="btn btn-secondary btn-sm">Yangilash</button>` : ""}
              <span class="date-pill">${escapeHtml(formatUzDate(getTodayISO()))} • ${escapeHtml(formatUzWeekday(getTodayISO()))}</span>
              ${renderThemeSwitch(false)}
            </div>
          </header>

          <main class="content">
            ${mainHtml}
          </main>
        </div>
      </div>
    `;
  }

  // ==================== PASSWORD CHANGE & LOGOUT ====================
  function renderOwnPasswordFields() {
    return `
      <div class="field">
        <label for="own-old-pass">Joriy parol</label>
        <input id="own-old-pass" class="input" type="password" required autocomplete="current-password" />
      </div>
      <div class="field">
        <label for="own-new-pass">Yangi parol (kamida ${MIN_PASSWORD_LENGTH} belgi)</label>
        <input id="own-new-pass" class="input" type="password" required minlength="${MIN_PASSWORD_LENGTH}" autocomplete="new-password" />
      </div>
      <div class="field">
        <label for="own-new-pass2">Yangi parolni takrorlang</label>
        <input id="own-new-pass2" class="input" type="password" required minlength="${MIN_PASSWORD_LENGTH}" autocomplete="new-password" />
      </div>
      <div id="own-pass-error" class="alert alert-danger" style="display:none;"></div>
    `;
  }

  // Muvaffaqiyatli bo'lsa true qaytaradi; xatoni formaning ichida ko'rsatadi.
  async function submitOwnPassword(user) {
    const oldPass = document.getElementById("own-old-pass").value;
    const newPass = document.getElementById("own-new-pass").value;
    const newPass2 = document.getElementById("own-new-pass2").value;
    const errEl = document.getElementById("own-pass-error");
    const fail = (msg) => {
      errEl.style.display = "flex";
      errEl.textContent = msg;
      return false;
    };
    errEl.style.display = "none";

    if (newPass.length < MIN_PASSWORD_LENGTH) return fail(`Yangi parol kamida ${MIN_PASSWORD_LENGTH} ta belgidan iborat bo'lishi kerak.`);
    if (newPass !== newPass2) return fail("Yangi parollar bir-biriga mos kelmadi.");
    if (newPass === oldPass) return fail("Yangi parol eskisidan farq qilishi kerak.");

    if (IS_SUPABASE) {
      try {
        await callRpc("rpc_change_own_password", {
          p_token: sessionToken,
          p_old_password: oldPass,
          p_new_password: newPass
        });
      } catch (err) {
        return fail(err.message || "Parolni almashtirib bo'lmadi.");
      }
      return true;
    }

    const target = db.users.find((u) => u.id === user.id);
    if (!target || target.password !== oldPass) return fail("Joriy parol noto'g'ri.");
    target.password = newPass;
    saveDb(db);
    return true;
  }

  function renderForcePasswordChange(user) {
    return `
      <div style="min-height:100vh; display:grid; place-items:center; padding:24px;">
        ${renderThemeSwitch(true)}
        <div class="card" style="max-width:420px; width:100%;">
          <div class="card-title" style="margin-bottom:6px;">Yangi parol o'rnating</div>
          <p class="muted" style="margin-bottom:16px;">
            Assalomu alaykum, <strong>${escapeHtml(user.fullName)}</strong>! Xavfsizlik uchun birinchi kirishda
            (yoki admin parolingizni tiklaganidan so'ng) o'zingiz yangi parol o'rnatishingiz kerak.
          </p>
          <form id="force-pass-form" class="form-grid">
            ${renderOwnPasswordFields()}
            <button type="submit" id="force-pass-submit" class="btn btn-primary" style="width:100%;">Saqlash va davom etish</button>
          </form>
          <button type="button" id="force-logout-btn" class="btn btn-secondary" style="width:100%; margin-top:10px;">Chiqish</button>
        </div>
      </div>
    `;
  }

  function bindForcePasswordEvents(user) {
    const form = document.getElementById("force-pass-form");
    const submitBtn = document.getElementById("force-pass-submit");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      submitBtn.disabled = true;
      submitBtn.textContent = "Saqlanmoqda...";
      const ok = await submitOwnPassword(user);
      if (ok) {
        showToast("Parol muvaffaqiyatli o'rnatildi.");
        await refreshFromSupabase({ silent: true });
        return;
      }
      submitBtn.disabled = false;
      submitBtn.textContent = "Saqlash va davom etish";
    });
    document.getElementById("force-logout-btn").addEventListener("click", logout);
  }

  function openOwnPasswordModal(user) {
    openModal(
      "Parolni almashtirish",
      `
        <form id="own-pass-form" class="form-grid">
          ${renderOwnPasswordFields()}
          <div class="modal-actions">
            <button type="button" class="btn btn-secondary" data-modal-cancel>Bekor qilish</button>
            <button type="submit" class="btn btn-primary">Saqlash</button>
          </div>
        </form>
      `
    );
    document.querySelector("[data-modal-cancel]").addEventListener("click", closeModal);
    document.getElementById("own-pass-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const ok = await submitOwnPassword(user);
      if (!ok) return;
      closeModal();
      showToast("Parol muvaffaqiyatli almashtirildi.");
      if (IS_SUPABASE) await refreshFromSupabase({ silent: true });
      else render();
    });
  }

  // Supabase rejimida serverga yozadi; demo rejimida applyLocal() mahalliy bazani o'zgartiradi
  // (applyLocal xato matnini qaytarsa, amal bekor qilinadi).
  async function mutate(fnName, params, successMsg, applyLocal) {
    if (IS_SUPABASE) return runRemoteMutation(fnName, params, successMsg);
    const err = applyLocal();
    if (err) {
      showToast(err, "error");
      return false;
    }
    saveDb(db);
    if (successMsg) showToast(successMsg);
    render();
    return true;
  }

  function isGroupNameTaken(name, excludeId) {
    return db.groups.some((g) => g.id !== excludeId && g.name.toLowerCase() === name.toLowerCase());
  }

  // Guruh nomi va izohini tahrirlash (admin: rpc_admin_update_group, ustoz: rpc_teacher_update_group)
  function openGroupEditModal(group, fnName) {
    openModal(
      "Guruhni tahrirlash",
      `
        <form id="modal-group-form" class="form-grid">
          <div class="field">
            <label for="edit-group-name">Guruh nomi</label>
            <input id="edit-group-name" class="input" type="text" value="${escapeHtml(group.name)}" required />
          </div>
          <div class="field">
            <label for="edit-group-desc">Yo'nalish / izoh</label>
            <input id="edit-group-desc" class="input" type="text" value="${escapeHtml(group.description || "")}" />
          </div>
          <div class="modal-actions">
            <button type="button" class="btn btn-secondary" data-modal-cancel>Bekor qilish</button>
            <button type="submit" class="btn btn-primary">Saqlash</button>
          </div>
        </form>
      `
    );
    document.querySelector("[data-modal-cancel]").addEventListener("click", closeModal);
    document.getElementById("modal-group-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = document.getElementById("edit-group-name").value.trim();
      const description = document.getElementById("edit-group-desc").value.trim();
      if (!name) return;
      if (isGroupNameTaken(name, group.id)) {
        showToast("Bunday nomli guruh allaqachon mavjud.", "error");
        return;
      }
      closeModal();
      await mutate(
        fnName,
        { p_group_id: group.id, p_name: name, p_description: description },
        `"${name}" guruhi yangilandi.`,
        () => {
          const g = db.groups.find((x) => x.id === group.id);
          if (!g) return "Guruh topilmadi.";
          g.name = name;
          g.description = description;
          return null;
        }
      );
    });
  }

  async function logout() {
    if (IS_SUPABASE && sessionToken) {
      const oldToken = sessionToken;
      sessionToken = null;
      remoteCurrentUser = null;
      saveToken(null);
      try {
        await callRpc("rpc_logout", { p_token: oldToken });
      } catch (e) {
        // tarmoq xatosini e'tiborsiz qoldiramiz
      }
    } else {
      currentUserId = null;
      saveSessionUserId(null);
    }
    ui.sidebarOpen = false;
    ui.teacherDraftKey = "";
    render();
  }

  // ==================== RENDER & EVENT BINDING ====================
  function render() {
    const appEl = document.getElementById("app");
    if (isBootstrapping) {
      appEl.innerHTML = `
        <div style="min-height:100vh; display:grid; place-items:center; padding:24px;">
          <div class="card" style="max-width:380px; width:100%; text-align:center;">
            <div class="card-title" style="margin-bottom:6px;">Ma'lumotlar yuklanmoqda...</div>
            <div class="muted">Supabase bazasiga ulanilmoqda</div>
          </div>
        </div>
      `;
      return;
    }

    const user = getCurrentUser();

    if (!user) {
      appEl.innerHTML = renderLogin();
      bindLoginEvents();
      return;
    }

    if (IS_SUPABASE && user.mustChangePassword) {
      appEl.innerHTML = renderForcePasswordChange(user);
      bindForcePasswordEvents(user);
      return;
    }

    appEl.innerHTML = renderAppShell(user);
    bindShellEvents(user);
  }

  function bindLoginEvents() {
    const form = document.getElementById("login-form");
    const errEl = document.getElementById("login-error");
    const userInput = document.getElementById("login-username");
    const passInput = document.getElementById("login-password");
    const submitBtn = document.getElementById("login-submit-btn");

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const login = userInput.value.trim();
      const password = passInput.value;

      if (IS_SUPABASE) {
        errEl.style.display = "none";
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = "Tekshirilmoqda...";
        }
        try {
          const result = await callRpc("rpc_login", { p_login: login, p_password: password });
          if (!result || result.error || !result.token) {
            throw new Error((result && result.error) || "Login yoki parol noto'g'ri.");
          }
          sessionToken = result.token;
          remoteCurrentUser = result.user;
          saveToken(sessionToken);
          ui.sidebarOpen = false;
          ui.teacherDraftKey = "";
          showToast(`Xush kelibsiz, ${result.user.fullName}!`);
          await refreshFromSupabase();
        } catch (err) {
          errEl.style.display = "flex";
          errEl.textContent = err.message || "Login yoki parol noto'g'ri.";
        } finally {
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = "Kirish";
          }
        }
        return;
      }

      const found = db.users.find((u) => u.login === login && u.password === password);
      if (!found) {
        errEl.style.display = "flex";
        errEl.textContent = "Login yoki parol noto'g'ri. Qaytadan tekshiring.";
        return;
      }
      currentUserId = found.id;
      saveSessionUserId(found.id);
      ui.sidebarOpen = false;
      ui.teacherDraftKey = "";
      showToast(`Xush kelibsiz, ${found.fullName}!`);
      render();
    });

    document.querySelectorAll("[data-demo-login]").forEach((btn) => {
      btn.addEventListener("click", () => {
        userInput.value = btn.dataset.demoLogin;
        passInput.value = btn.dataset.demoPass;
        form.requestSubmit();
      });
    });

    const resetBtn = document.getElementById("reset-demo-btn");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        db = createSeedData();
        saveDb(db);
        showToast("Demo ma'lumotlar boshlang'ich holatga qaytarildi.");
        render();
      });
    }
  }

  function bindShellEvents(user) {
    const logoutBtn = document.getElementById("logout-btn");
    if (logoutBtn) logoutBtn.addEventListener("click", logout);

    const ownPassBtn = document.getElementById("own-pass-btn");
    if (ownPassBtn) ownPassBtn.addEventListener("click", () => openOwnPasswordModal(user));

    const refreshBtn = document.getElementById("refresh-data-btn");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", () => {
        refreshFromSupabase({ silent: true });
      });
    }

    const menuBtn = document.getElementById("mobile-menu-btn");
    if (menuBtn) {
      menuBtn.addEventListener("click", () => {
        ui.sidebarOpen = !ui.sidebarOpen;
        const sidebar = document.querySelector(".sidebar");
        if (sidebar) sidebar.classList.toggle("open", ui.sidebarOpen);
      });
    }

    document.querySelectorAll("[data-nav-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui[btn.dataset.navTab] = btn.dataset.navId;
        ui.sidebarOpen = false;
        render();
      });
    });

    document.querySelectorAll("[data-type-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui[btn.dataset.typeTab] = btn.dataset.typeValue;
        render();
      });
    });

    if (user.role === "student") bindStudentEvents(user);
    else if (user.role === "teacher") bindTeacherEvents(user);
    else if (user.role === "admin") bindAdminEvents(user);
  }

  function openAbsentModal(lesson, dateStr, send, prevReason) {
    openModal(
      "Darsga kira olmayman",
      `
        <form id="absent-form" class="form-grid">
          <div class="muted"><strong>${escapeHtml(lessonTitle(lesson))}</strong>, ${escapeHtml(formatUzDate(dateStr))}</div>
          <div class="field">
            <label for="absent-reason">Sababi</label>
            <textarea id="absent-reason" class="input req-textarea" maxlength="300" minlength="3" placeholder="Masalan: Kasal bo'lib qoldim" required>${escapeHtml(prevReason)}</textarea>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn btn-secondary" data-modal-cancel>Bekor qilish</button>
            <button type="submit" class="btn btn-primary">Ustozga yuborish</button>
          </div>
        </form>
      `
    );
    document.querySelector("[data-modal-cancel]").addEventListener("click", closeModal);
    document.getElementById("absent-reason").focus();
    document.getElementById("absent-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const reason = document.getElementById("absent-reason").value.trim();
      if (reason.length < 3) {
        showToast("Sababini yozing.", "error");
        return;
      }
      // Xato bo'lsa yozilgan matn yo'qolmasligi uchun oyna faqat muvaffaqiyatda yopiladi
      if (await send("absent", reason)) closeModal();
    });
  }

  function bindStudentEvents(student) {
    const sender = (lessonId, dateStr) => (kind, reason) => mutate(
      "rpc_student_send_request",
      { p_lesson_id: lessonId, p_date: dateStr, p_kind: kind, p_reason: reason },
      "Ustozga yuborildi. Tasdiqlashini kuting.",
      () => {
        db.requests = db.requests.filter((r) => !(r.lessonId === lessonId && r.date === dateStr && r.studentId === student.id));
        db.requests.push({ lessonId, date: dateStr, studentId: student.id, kind, reason, createdAt: new Date().toISOString() });
        return null;
      }
    );
    document.querySelectorAll("[data-checkin-came]").forEach((btn) => {
      btn.addEventListener("click", () => sender(btn.dataset.checkinCame, getTodayISO())("came", ""));
    });
    document.querySelectorAll("[data-checkin-absent]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const lesson = db.lessons.find((l) => l.id === btn.dataset.checkinAbsent);
        if (!lesson) return;
        const dateStr = getTodayISO();
        const req = getRequest(lesson.id, dateStr, student.id);
        openAbsentModal(lesson, dateStr, sender(lesson.id, dateStr), req ? req.reason : "");
      });
    });
    const attMonth = document.getElementById("student-att-month");
    if (attMonth) {
      attMonth.addEventListener("change", (e) => {
        ui.studentMonth = e.target.value || getCurrentMonthISO();
        render();
      });
    }
    const repMonth = document.getElementById("student-rep-month");
    if (repMonth) {
      repMonth.addEventListener("change", (e) => {
        ui.studentMonth = e.target.value || getCurrentMonthISO();
        render();
      });
    }
  }

  function bindTeacherGroupEvents(teacher) {
    const createForm = document.getElementById("teacher-create-group-form");
    if (createForm) {
      createForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const name = document.getElementById("tcg-name").value.trim();
        const description = document.getElementById("tcg-desc").value.trim();
        const subject = document.getElementById("tcg-subject").value.trim();
        const lessonType = document.getElementById("tcg-type").value;
        if (!name || !subject) return;
        if (isGroupNameTaken(name, null)) {
          showToast("Bunday nomli guruh allaqachon mavjud.", "error");
          return;
        }
        const sr = readScheduleEditor("tcg-sched");
        if (sr.error) {
          showToast(sr.error, "error");
          return;
        }
        await mutate(
          "rpc_teacher_create_group",
          { p_name: name, p_description: description, p_subject: subject, p_time: sr.time, p_weekly_schedule: sr.schedule, p_once_date: sr.onceDate, p_lesson_type: lessonType },
          `"${name}" guruhi ochildi.`,
          () => {
            const gid = uid("grp");
            db.groups.push({ id: gid, name, description });
            db.lessons.push({ id: uid("les"), subject, lessonType, groupId: gid, teacherId: teacher.id, ...scheduleFields(sr), timeOverrides: {} });
            return null;
          }
        );
      });
    }

    document.querySelectorAll("[data-teacher-edit-group]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const group = db.groups.find((g) => g.id === btn.dataset.teacherEditGroup);
        if (group) openGroupEditModal(group, "rpc_teacher_update_group");
      });
    });

    const setStudentGroup = (student, groupId, msg) => mutate(
      "rpc_teacher_set_student_group",
      { p_student_id: student.id, p_group_id: groupId },
      msg,
      () => {
        student.groupId = groupId;
        return null;
      }
    );

    document.querySelectorAll("[data-remove-student]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const student = db.users.find((u) => u.id === btn.dataset.removeStudent);
        if (!student) return;
        if (!window.confirm(`${student.fullName} guruhdan chiqarilsinmi?\n\nTalaba o'chirilmaydi va davomat tarixi saqlanadi. Keyin uni istalgan guruhga qayta qo'shish mumkin.`)) return;
        await setStudentGroup(student, null, `${student.fullName} guruhdan chiqarildi.`);
      });
    });

    document.querySelectorAll("[data-move-student-select]").forEach((sel) => {
      sel.addEventListener("change", async () => {
        const groupId = sel.value;
        if (!groupId) return;
        const student = db.users.find((u) => u.id === sel.dataset.moveStudentSelect);
        if (!student) return;
        if (!window.confirm(`${student.fullName} "${getGroupName(groupId)}" guruhiga o'tkazilsinmi?`)) {
          sel.value = "";
          return;
        }
        await setStudentGroup(student, groupId, `${student.fullName} "${getGroupName(groupId)}" guruhiga o'tkazildi.`);
      });
    });

    document.querySelectorAll("[data-attach-student-form]").forEach((form) => {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const groupId = form.dataset.attachStudentForm;
        const student = db.users.find((u) => u.id === form.elements.studentId.value);
        if (!student) return;
        await setStudentGroup(student, groupId, `${student.fullName} "${getGroupName(groupId)}" guruhiga qo'shildi.`);
      });
    });

    document.querySelectorAll("[data-add-student-form]").forEach((form) => {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const groupId = form.dataset.addStudentForm;
        const fullName = form.elements.fullName.value.trim();
        const login = form.elements.login.value.trim();
        const password = form.elements.password.value;
        if (!fullName || !login || !password) return;
        if (!/^[A-Za-z0-9._-]{3,40}$/.test(login)) {
          showToast("Login 3–40 ta lotin harf, raqam, nuqta yoki chiziqchadan iborat bo'lsin (bo'sh joysiz).", "error");
          return;
        }
        if (password.length < MIN_PASSWORD_LENGTH) {
          showToast(`Parol kamida ${MIN_PASSWORD_LENGTH} ta belgidan iborat bo'lishi kerak.`, "error");
          return;
        }
        if (db.users.some((u) => u.login.toLowerCase() === login.toLowerCase())) {
          showToast("Bu login band. Boshqa login tanlang.", "error");
          return;
        }
        await mutate(
          "rpc_teacher_add_student",
          { p_group_id: groupId, p_full_name: fullName, p_login: login, p_password: password },
          `${fullName} guruhga qo'shildi. Login: ${login}`,
          () => {
            db.users.push({ id: uid("usr"), role: "student", fullName, login, password, groupId });
            return null;
          }
        );
      });
    });
  }

  function bindTeacherHomeworkEvents(teacher) {
    const groupSel = document.getElementById("hw-group");
    if (!groupSel) return;
    groupSel.addEventListener("change", () => {
      ui.teacherHomeworkGroupId = groupSel.value;
      ui.teacherHomeworkId = "";
      render();
    });

    document.getElementById("hw-create-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const title = document.getElementById("hw-title").value.trim();
      const description = document.getElementById("hw-desc").value.trim();
      const dueDate = document.getElementById("hw-due").value;
      const groupId = ui.teacherHomeworkGroupId;
      if (!title || !dueDate) return;
      await mutate(
        "rpc_teacher_create_assignment",
        { p_group_id: groupId, p_title: title, p_description: description, p_due_date: dueDate },
        `"${title}" vazifasi berildi.`,
        () => {
          db.assignments.push({ id: uid("hw"), groupId, teacherId: teacher.id, title, description, dueDate, results: {} });
          return null;
        }
      );
    });

    document.querySelectorAll("[data-hw-open]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.hwOpen;
        const item = db.assignments.find((a) => a.id === id);
        ui.teacherHomeworkId = ui.teacherHomeworkId === id || !item ? "" : id;
        ui.teacherHomeworkDraft = item ? { ...item.results } : {};
        render();
        const card = document.getElementById("hw-mark-card");
        if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    document.querySelectorAll("[data-hw-delete]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.hwDelete;
        const item = db.assignments.find((a) => a.id === id);
        if (!item) return;
        if (!window.confirm(`"${item.title}" vazifasi o'chirilsinmi?\n\nTalabalarning shu vazifa bo'yicha belgilari ham o'chadi.`)) return;
        await mutate("rpc_teacher_delete_assignment", { p_assignment_id: id }, "Vazifa o'chirildi.", () => {
          db.assignments = db.assignments.filter((a) => a.id !== id);
          return null;
        });
      });
    });

    // Belgilashda sahifa qayta chizilmaydi: yuqoridagi formaga yozilgan matn o'chib ketmasligi uchun
    const setMark = (studentId, value) => {
      ui.teacherHomeworkDraft[studentId] = value;
      document.querySelectorAll(`[data-hw-student="${studentId}"]`).forEach((b) => {
        const opt = HOMEWORK_OPTIONS.find((o) => o.value === b.dataset.hwValue);
        b.classList.toggle(opt.btnClass, opt.value === value);
      });
    };
    document.querySelectorAll("[data-hw-student]").forEach((btn) => {
      btn.addEventListener("click", () => setMark(btn.dataset.hwStudent, btn.dataset.hwValue));
    });
    const allDone = document.getElementById("hw-all-done");
    if (allDone) {
      allDone.addEventListener("click", () => {
        getStudentsByGroup(ui.teacherHomeworkGroupId).forEach((s) => setMark(s.id, "Topshirdi"));
      });
    }
    const saveBtn = document.getElementById("hw-save");
    if (saveBtn) {
      saveBtn.addEventListener("click", async () => {
        const id = ui.teacherHomeworkId;
        const results = { ...ui.teacherHomeworkDraft };
        if (!Object.keys(results).length) {
          showToast("Avval kamida bitta talabani belgilang.", "error");
          return;
        }
        const ok = await mutate("rpc_teacher_save_assignment_results", { p_assignment_id: id, p_results: results }, "Vazifa natijalari saqlandi.", () => {
          db.assignments.find((a) => a.id === id).results = results;
          return null;
        });
        if (ok) {
          ui.teacherHomeworkId = "";
          render();
        }
      });
    }
  }

  function bindAttendanceEvents(user) {
    const isAdmin = user.role === "admin";
    const attLesson = document.getElementById("att-lesson-select");
    if (attLesson) {
      attLesson.addEventListener("change", (e) => {
        ui.teacherAttendanceLessonId = e.target.value;
        ui.teacherDraftKey = "";
        render();
      });
    }
    const attDate = document.getElementById("att-date-input");
    if (attDate) {
      attDate.addEventListener("change", (e) => {
        ui.teacherAttendanceDate = e.target.value || getTodayISO();
        ui.teacherDraftKey = "";
        render();
      });
    }
    const editAttBtn = document.getElementById("edit-attendance-btn");
    if (editAttBtn) {
      editAttBtn.addEventListener("click", () => {
        ui.teacherAttendanceEditing = true;
        render();
      });
    }
    document.querySelectorAll("[data-student-status]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const studentId = btn.dataset.studentStatus;
        const statusVal = btn.dataset.statusValue;
        ui.teacherDraftRecords[studentId] = statusVal;
        delete ui.teacherAutoMarks[studentId];
        render();
      });
    });
    const markAllBtn = document.getElementById("mark-all-present-btn");
    if (markAllBtn) {
      markAllBtn.addEventListener("click", () => {
        const lesson = db.lessons.find((l) => l.id === ui.teacherAttendanceLessonId);
        getStudentsByGroup(lesson.groupId).forEach((s) => {
          // Belgilangan va "Kira olmayman" deganlarga tegilmaydi
          const req = getRequest(lesson.id, ui.teacherAttendanceDate || getTodayISO(), s.id);
          if (!ui.teacherDraftRecords[s.id] && req?.kind !== "absent") ui.teacherDraftRecords[s.id] = "Keldi";
        });
        render();
      });
    }
    const saveAttBtn = document.getElementById("save-attendance-btn");
    if (saveAttBtn) {
      saveAttBtn.addEventListener("click", async () => {
        const lesson = db.lessons.find((l) => l.id === ui.teacherAttendanceLessonId);
        if (!lesson) return;
        const dateStr = ui.teacherAttendanceDate || getTodayISO();
        const win = getAttendanceWindow(lesson, dateStr);
        if (!isAdmin && !win.open) {
          showToast("Davomat vaqti tugagan.", "error");
          render();
          return;
        }
        const records = { ...ui.teacherDraftRecords };
        const key = getAttendanceKey(lesson.id, dateStr);
        const unmarked = getStudentsByGroup(lesson.groupId).filter((s) => !records[s.id]);
        if (!db.attendance[key] && unmarked.length) {
          showToast(`Hali belgilanmagan: ${unmarked.map((s) => s.fullName).join(", ")}`, "error");
          return;
        }
        const timeStr = win.time || (db.attendance[key] ? db.attendance[key].time : "");
        const ok = await mutate(
          isAdmin ? "rpc_admin_save_attendance" : "rpc_teacher_save_attendance",
          { p_lesson_id: lesson.id, p_date: dateStr, p_records: records, ...(isAdmin ? {} : { p_time: timeStr }) },
          `${formatUzDate(dateStr)} (${timeStr}) davomati saqlandi.`,
          () => {
            db.attendance[key] = {
              lessonId: lesson.id,
              date: dateStr,
              time: timeStr,
              teacherId: lesson.teacherId,
              updatedAt: new Date().toISOString(),
              records
            };
            return null;
          }
        );
        // Saqlangach ro'yxat faqat ko'rish holatiga o'tadi
        if (ok) {
          ui.teacherDraftKey = "";
          render();
        }
      });
    }
  }

  function bindTeacherEvents(teacher) {
    bindTeacherGroupEvents(teacher);
    bindTeacherHomeworkEvents(teacher);
    // Go to attendance from Today's cards
    document.querySelectorAll("[data-go-attendance]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.teacherAttendanceLessonId = btn.dataset.goAttendance;
        ui.teacherLessonType = getLessonType(db.lessons.find((l) => l.id === btn.dataset.goAttendance));
        ui.teacherAttendanceDate = getTodayISO();
        ui.teacherDraftKey = "";
        ui.teacherTab = "attendance";
        render();
      });
    });

    // Schedule tab
    const schLesson = document.getElementById("teacher-sch-lesson");
    if (schLesson) {
      schLesson.addEventListener("change", (e) => {
        ui.teacherScheduleLessonId = e.target.value;
        render();
      });
    }
    const schMonth = document.getElementById("teacher-sch-month");
    if (schMonth) {
      schMonth.addEventListener("change", (e) => {
        ui.teacherScheduleMonth = e.target.value || getCurrentMonthISO();
        render();
      });
    }
    const schedForm = document.getElementById("teacher-schedule-form");
    if (schedForm) {
      schedForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const lesson = db.lessons.find((l) => l.id === ui.teacherScheduleLessonId);
        if (!lesson) return;
        const sr = readScheduleEditor("teacher-sched-editor");
        if (sr.error) {
          showToast(sr.error, "error");
          return;
        }
        const preview = formatSchedule(scheduleFields(sr));
        await mutate(
          "rpc_teacher_set_schedule",
          { p_lesson_id: lesson.id, p_weekly_schedule: sr.schedule, p_time: sr.time, p_once_date: sr.onceDate },
          `Jadval saqlandi: ${preview}`,
          () => {
            Object.assign(lesson, scheduleFields(sr));
            return null;
          }
        );
      });
    }
    document.querySelectorAll("[data-save-day-time]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const dateStr = btn.dataset.saveDayTime;
        const input = document.querySelector(`[data-day-time-input="${dateStr}"]`);
        const lesson = db.lessons.find((l) => l.id === ui.teacherScheduleLessonId);
        if (!lesson || !input || !input.value) return;
        if (IS_SUPABASE) {
          await runRemoteMutation(
            "rpc_teacher_set_day_time",
            { p_lesson_id: lesson.id, p_date: dateStr, p_time: input.value },
            `${formatUzShortDate(dateStr)} uchun dars soati ${input.value} etib belgilandi.`
          );
          return;
        }
        if (!lesson.timeOverrides) lesson.timeOverrides = {};
        lesson.timeOverrides[dateStr] = input.value;
        saveDb(db);
        showToast(`${formatUzShortDate(dateStr)} uchun dars soati ${input.value} etib belgilandi.`);
        render();
      });
    });
    document.querySelectorAll("[data-clear-day-time]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const dateStr = btn.dataset.clearDayTime;
        const lesson = db.lessons.find((l) => l.id === ui.teacherScheduleLessonId);
        if (!lesson) return;
        if (IS_SUPABASE) {
          await runRemoteMutation(
            "rpc_teacher_set_day_time",
            { p_lesson_id: lesson.id, p_date: dateStr, p_time: null },
            `${formatUzShortDate(dateStr)} jadvaldagi soatga qaytarildi.`
          );
          return;
        }
        if (!lesson.timeOverrides) return;
        delete lesson.timeOverrides[dateStr];
        saveDb(db);
        showToast(`${formatUzShortDate(dateStr)} jadvaldagi soatga qaytarildi.`);
        render();
      });
    });

    bindAttendanceEvents(teacher);

    // Report tab
    const repLesson = document.getElementById("rep-lesson-select");
    if (repLesson) {
      repLesson.addEventListener("change", (e) => {
        ui.teacherReportKey = e.target.value;
        render();
      });
    }
    const repMonth = document.getElementById("rep-month-input");
    if (repMonth) {
      repMonth.addEventListener("change", (e) => {
        ui.teacherReportMonth = e.target.value || getCurrentMonthISO();
        render();
      });
    }
  }

  function bindAdminEvents(admin) {
    bindAttendanceEvents(admin);
    // Users tab
    const newRoleSelect = document.getElementById("new-user-role");
    const newGroupWrap = document.getElementById("new-user-group-wrap");
    if (newRoleSelect && newGroupWrap) {
      const toggleGroup = () => {
        newGroupWrap.style.display = newRoleSelect.value === "student" ? "flex" : "none";
      };
      toggleGroup();
      newRoleSelect.addEventListener("change", toggleGroup);
    }

    const addUserForm = document.getElementById("admin-add-user-form");
    if (addUserForm) {
      addUserForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const role = document.getElementById("new-user-role").value;
        const fullName = document.getElementById("new-user-name").value.trim();
        const groupId = role === "student" ? document.getElementById("new-user-group").value : null;
        const login = document.getElementById("new-user-login").value.trim();
        const password = document.getElementById("new-user-pass").value;

        if (!fullName || !login || !password) return;
        if (password.length < MIN_PASSWORD_LENGTH) {
          showToast(`Parol kamida ${MIN_PASSWORD_LENGTH} ta belgidan iborat bo'lishi kerak.`, "error");
          return;
        }
        if (!/^[A-Za-z0-9._-]{3,40}$/.test(login)) {
          showToast("Login 3–40 ta lotin harf, raqam, nuqta yoki chiziqchadan iborat bo'lsin (bo'sh joysiz).", "error");
          return;
        }
        if (role === "student" && !groupId) {
          showToast("Avval guruh yarating.", "error");
          return;
        }
        if (db.users.some((u) => u.login.toLowerCase() === login.toLowerCase())) {
          showToast("Bu login band. Boshqa login tanlang.", "error");
          return;
        }

        if (IS_SUPABASE) {
          await runRemoteMutation(
            "rpc_admin_create_user",
            {
              p_role: role,
              p_full_name: fullName,
              p_login: login,
              p_password: password,
              p_group_id: groupId
            },
            `${fullName} (${ROLE_LABELS[role]}) tizimga qo'shildi.`
          );
          return;
        }

        db.users.push({
          id: uid("usr"),
          role,
          fullName,
          login,
          password,
          groupId
        });
        saveDb(db);
        showToast(`${fullName} (${ROLE_LABELS[role]}) tizimga qo'shildi.`);
        render();
      });
    }

    const roleFilter = document.getElementById("admin-role-filter");
    if (roleFilter) {
      roleFilter.addEventListener("change", (e) => {
        ui.adminRoleFilter = e.target.value;
        render();
      });
    }
    const userSearch = document.getElementById("admin-user-search");
    if (userSearch) {
      userSearch.addEventListener("input", (e) => {
        ui.adminSearch = e.target.value;
        const tbody = document.getElementById("admin-users-tbody");
        if (tbody) {
          tbody.innerHTML = renderAdminUserRows(getFilteredAdminUsers(), admin);
          bindAdminUserRowButtons(admin);
        }
      });
    }

    bindAdminUserRowButtons(admin);
    bindAdminScheduleEvents();
  }

  function bindAdminUserRowButtons(admin) {

    document.querySelectorAll("[data-edit-user]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = db.users.find((u) => u.id === btn.dataset.editUser);
        if (!target) return;
        const isStudent = target.role === "student";
        const isTeacher = target.role === "teacher";
        const teacherLessons = isTeacher ? getTeacherLessons(target.id) : [];
        openModal(
          "Foydalanuvchini tahrirlash",
          `
            <form id="modal-edit-user-form" class="form-grid">
              <div class="muted">Rol: <strong>${ROLE_LABELS[target.role]}</strong></div>
              <div class="field">
                <label for="edit-user-name">F.I.Sh.</label>
                <input id="edit-user-name" class="input" type="text" value="${escapeHtml(target.fullName)}" required />
              </div>
              <div class="field">
                <label for="edit-user-login">Login</label>
                <input id="edit-user-login" class="input" type="text" value="${escapeHtml(target.login)}" required />
              </div>
              ${isStudent ? `
                <div class="field">
                  <label for="edit-user-group">Guruh</label>
                  <select id="edit-user-group" class="select">
                    ${db.groups.map((g) => `<option value="${escapeHtml(g.id)}" ${g.id === target.groupId ? "selected" : ""}>${escapeHtml(g.name)}</option>`).join("")}
                  </select>
                </div>
                <div class="muted" style="font-size:13px;">Boshqa guruhga o'tkazilsa, eski davomat yozuvlari bazada saqlanib qoladi. Talaba yangi guruhdagi darslarini ko'radi.</div>
              ` : ""}
              ${isTeacher ? `
                <label style="display:flex; gap:10px; align-items:flex-start; cursor:pointer;">
                  <input id="edit-user-can-manage" type="checkbox" style="margin-top:3px; width:18px; height:18px;" ${target.canManageGroups ? "checked" : ""} />
                  <span>
                    <strong>Guruhlarni boshqarish ruxsati</strong><br />
                    <span class="muted" style="font-size:12.5px;">Ustoz yangi guruh ocha oladi, o'z guruhlari nomini o'zgartiradi, talaba qo'shadi va guruhdan chiqaradi.</span>
                  </span>
                </label>
              ` : ""}
              <div class="modal-actions">
                <button type="button" class="btn btn-secondary" data-modal-cancel>Bekor qilish</button>
                <button type="submit" class="btn btn-primary">Saqlash</button>
              </div>
            </form>
            ${isTeacher ? `
              <div style="border-top:1px solid var(--border); margin-top:18px; padding-top:16px;">
                <div style="font-weight:700; margin-bottom:8px;">Biriktirilgan guruhlar</div>
                ${teacherLessons.length ? `
                  <ul style="margin:0 0 12px 18px; padding:0;">
                    ${teacherLessons.map((l) => `<li><strong>${escapeHtml(getGroupName(l.groupId))}</strong> — ${escapeHtml(lessonTitle(l))} (${escapeHtml(formatSchedule(l))})</li>`).join("")}
                  </ul>
                ` : `<div class="muted" style="margin-bottom:12px;">Hali hech qaysi guruhga biriktirilmagan.</div>`}
                ${db.groups.length ? `
                  <form id="modal-attach-group-form" class="form-grid">
                    <div class="field">
                      <label for="attach-group">Guruhga biriktirish</label>
                      <select id="attach-group" class="select">
                        ${db.groups.map((g) => `<option value="${escapeHtml(g.id)}">${escapeHtml(g.name)}</option>`).join("")}
                      </select>
                    </div>
                    <div class="field">
                      <label for="attach-subject">Fan nomi</label>
                      <input id="attach-subject" class="input" type="text" placeholder="Masalan: Ingliz tili" required />
                    </div>
                    ${renderScheduleEditor("attach-sched", null)}
                    <div class="muted" style="font-size:12.5px;">Keyin ustoz jadvalni o'zi ham o'zgartira oladi.</div>
                    <button type="submit" class="btn btn-secondary">Guruhga biriktirish</button>
                  </form>
                ` : `<div class="muted">Avval "Guruhlar va jadval" bo'limida guruh yarating.</div>`}
              </div>
            ` : ""}
          `
        );
        document.querySelector("[data-modal-cancel]").addEventListener("click", closeModal);
        const attachForm = document.getElementById("modal-attach-group-form");
        if (attachForm) {
          attachForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            const groupId = document.getElementById("attach-group").value;
            const subject = document.getElementById("attach-subject").value.trim();
            if (!groupId || !subject) return;
            const sr = readScheduleEditor("attach-sched");
            if (sr.error) {
              showToast(sr.error, "error");
              return;
            }
            const msg = `${target.fullName} "${getGroupName(groupId)}" guruhiga biriktirildi: ${formatSchedule(scheduleFields(sr))}`;
            closeModal();
            if (IS_SUPABASE) {
              await runRemoteMutation(
                "rpc_admin_create_lesson",
                { p_subject: subject, p_group_id: groupId, p_teacher_id: target.id, p_default_time: sr.time, p_weekly_schedule: sr.schedule, p_once_date: sr.onceDate },
                msg
              );
              return;
            }
            db.lessons.push({ id: uid("les"), subject, groupId, teacherId: target.id, ...scheduleFields(sr), timeOverrides: {} });
            saveDb(db);
            showToast(msg);
            render();
          });
        }
        document.getElementById("modal-edit-user-form").addEventListener("submit", async (e) => {
          e.preventDefault();
          const fullName = document.getElementById("edit-user-name").value.trim();
          const login = document.getElementById("edit-user-login").value.trim();
          const groupId = isStudent ? document.getElementById("edit-user-group").value : null;
          const canManage = isTeacher ? document.getElementById("edit-user-can-manage").checked : false;

          if (!fullName || !login) return;
          if (!/^[A-Za-z0-9._-]{3,40}$/.test(login)) {
            showToast("Login 3–40 ta lotin harf, raqam, nuqta yoki chiziqchadan iborat bo'lsin (bo'sh joysiz).", "error");
            return;
          }
          if (db.users.some((u) => u.id !== target.id && u.login.toLowerCase() === login.toLowerCase())) {
            showToast("Bu login band. Boshqa login tanlang.", "error");
            return;
          }
          if (isStudent && !groupId) {
            showToast("Guruhni tanlang.", "error");
            return;
          }

          if (IS_SUPABASE) {
            closeModal();
            await runRemoteMutation(
              "rpc_admin_update_user",
              { p_user_id: target.id, p_full_name: fullName, p_login: login, p_group_id: groupId, p_can_manage_groups: canManage },
              `${fullName} ma'lumotlari yangilandi.`
            );
            return;
          }
          target.fullName = fullName;
          target.login = login;
          if (isStudent) target.groupId = groupId;
          if (isTeacher) target.canManageGroups = canManage;
          saveDb(db);
          closeModal();
          showToast(`${fullName} ma'lumotlari yangilandi.`);
          render();
        });
      });
    });

    document.querySelectorAll("[data-change-password]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = db.users.find((u) => u.id === btn.dataset.changePassword);
        if (!target) return;
        openModal(
          "Parolni almashtirish",
          `
            <form id="modal-pass-form" class="form-grid">
              <div class="muted">Foydalanuvchi: <strong>${escapeHtml(target.fullName)}</strong> (<span class="mono">${escapeHtml(target.login)}</span>)</div>
              ${IS_SUPABASE && target.id !== admin.id ? `<div class="muted">Bu vaqtinchalik parol bo'ladi: foydalanuvchi keyingi kirishda o'ziga yangi parol o'rnatadi. Uning boshqa qurilmalardagi sessiyalari yopiladi.</div>` : ""}
              <div class="field">
                <label for="modal-new-pass">Yangi parol</label>
                <input id="modal-new-pass" class="input" type="text" value="${IS_SUPABASE ? "" : escapeHtml(target.password)}" placeholder="Yangi parolni kiriting" required />
              </div>
              <div class="modal-actions">
                <button type="button" class="btn btn-secondary" data-modal-cancel>Bekor qilish</button>
                <button type="submit" class="btn btn-primary">Saqlash</button>
              </div>
            </form>
          `
        );
        document.querySelector("[data-modal-cancel]").addEventListener("click", closeModal);
        document.getElementById("modal-pass-form").addEventListener("submit", async (e) => {
          e.preventDefault();
          const nextPass = document.getElementById("modal-new-pass").value;
          if (!nextPass) return;
          if (nextPass.length < MIN_PASSWORD_LENGTH) {
            showToast(`Parol kamida ${MIN_PASSWORD_LENGTH} ta belgidan iborat bo'lishi kerak.`, "error");
            return;
          }
          if (IS_SUPABASE) {
            closeModal();
            await runRemoteMutation(
              "rpc_admin_change_password",
              { p_user_id: target.id, p_new_password: nextPass },
              `${target.fullName} uchun parol yangilandi.`
            );
            return;
          }
          target.password = nextPass;
          saveDb(db);
          closeModal();
          showToast(`${target.fullName} uchun parol yangilandi.`);
          render();
        });
      });
    });

    document.querySelectorAll("[data-delete-user]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const targetId = btn.dataset.deleteUser;
        if (targetId === admin.id) return;
        const target = db.users.find((u) => u.id === targetId);
        if (!target) return;
        if (target.role === "teacher" && db.lessons.some((l) => l.teacherId === targetId)) {
          showToast("Avval bu ustozga biriktirilgan darslarni boshqa ustozga o'tkazing yoki o'chiring.", "error");
          return;
        }
        const warn = target.role === "student"
          ? `${target.fullName} o'chirilsinmi?\n\nDiqqat: bu talabaning BUTUN davomat tarixi ham o'chib ketadi. Bu amalni qaytarib bo'lmaydi.`
          : `${target.fullName} o'chirilsinmi? Bu amalni qaytarib bo'lmaydi.`;
        if (!window.confirm(warn)) return;
        if (IS_SUPABASE) {
          await runRemoteMutation(
            "rpc_admin_delete_user",
            { p_user_id: targetId },
            `${target.fullName} o'chirildi.`
          );
          return;
        }
        db.users = db.users.filter((u) => u.id !== targetId);
        saveDb(db);
        showToast(`${target.fullName} o'chirildi.`);
        render();
      });
    });
  }

  function bindAdminScheduleEvents() {

    // Schedule & Groups tab
    const addGroupForm = document.getElementById("admin-add-group-form");
    if (addGroupForm) {
      addGroupForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const name = document.getElementById("new-group-name").value.trim();
        const description = document.getElementById("new-group-desc").value.trim();
        if (!name) return;
        if (db.groups.some((g) => g.name.toLowerCase() === name.toLowerCase())) {
          showToast("Bunday nomli guruh allaqachon mavjud.", "error");
          return;
        }
        if (IS_SUPABASE) {
          await runRemoteMutation(
            "rpc_admin_create_group",
            { p_name: name, p_description: description },
            `${name} guruhi qo'shildi.`
          );
          return;
        }
        db.groups.push({ id: uid("grp"), name, description });
        saveDb(db);
        showToast(`${name} guruhi qo'shildi.`);
        render();
      });
    }

    const thresholdForm = document.getElementById("admin-threshold-form");
    if (thresholdForm) {
      thresholdForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const val = Number(document.getElementById("threshold-input").value);
        if (Number.isNaN(val) || val < 1 || val > 100) return;
        if (IS_SUPABASE) {
          await runRemoteMutation(
            "rpc_admin_update_threshold",
            { p_threshold: val },
            `Qoldirish chegarasi ${val}% etib saqlandi.`
          );
          return;
        }
        db.settings.absenceThresholdPercent = val;
        saveDb(db);
        showToast(`Qoldirish chegarasi ${val}% etib saqlandi.`);
        render();
      });
    }

    document.querySelectorAll("[data-edit-group]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const group = db.groups.find((g) => g.id === btn.dataset.editGroup);
        if (group) openGroupEditModal(group, "rpc_admin_update_group");
      });
    });

    document.querySelectorAll("[data-delete-group]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const gid = btn.dataset.deleteGroup;
        const hasStudents = db.users.some((u) => u.role === "student" && u.groupId === gid);
        const hasLessons = db.lessons.some((l) => l.groupId === gid);
        if (hasStudents || hasLessons) {
          showToast("Avval bu guruhdagi talabalar va darslarni o'chiring.", "error");
          return;
        }
        if (!window.confirm(`"${getGroupName(gid)}" guruhi o'chirilsinmi?`)) return;
        if (IS_SUPABASE) {
          await runRemoteMutation(
            "rpc_admin_delete_group",
            { p_group_id: gid },
            "Guruh o'chirildi."
          );
          return;
        }
        db.groups = db.groups.filter((g) => g.id !== gid);
        saveDb(db);
        showToast("Guruh o'chirildi.");
        render();
      });
    });

    const addLessonForm = document.getElementById("admin-add-lesson-form");
    if (addLessonForm) {
      addLessonForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const subject = document.getElementById("new-lesson-subject").value.trim();
        const groupId = document.getElementById("new-lesson-group").value;
        const teacherId = document.getElementById("new-lesson-teacher").value;
        const lessonType = document.getElementById("new-lesson-type").value;
        if (!subject || !groupId || !teacherId) {
          showToast("Guruh va ustoz mavjudligini tekshiring.", "error");
          return;
        }
        const sr = readScheduleEditor("new-lesson-sched");
        if (sr.error) {
          showToast(sr.error, "error");
          return;
        }
        if (IS_SUPABASE) {
          await runRemoteMutation(
            "rpc_admin_create_lesson",
            {
              p_subject: subject,
              p_group_id: groupId,
              p_teacher_id: teacherId,
              p_default_time: sr.time,
              p_weekly_schedule: sr.schedule,
              p_once_date: sr.onceDate,
              p_lesson_type: lessonType
            },
            `"${subject}" darsi jadvalga qo'shildi: ${formatSchedule(scheduleFields(sr))}`
          );
          return;
        }
        db.lessons.push({
          id: uid("les"),
          subject,
          lessonType,
          groupId,
          teacherId,
          ...scheduleFields(sr),
          timeOverrides: {}
        });
        saveDb(db);
        showToast(`"${subject}" darsi jadvalga qo'shildi.`);
        render();
      });
    }

    document.querySelectorAll("[data-edit-lesson-time]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const lesson = db.lessons.find((l) => l.id === btn.dataset.editLessonTime);
        if (!lesson) return;
        const teachers = db.users.filter((u) => u.role === "teacher");
        openModal(
          "Dars va soatni tahrirlash",
          `
            <form id="modal-lesson-form" class="form-grid">
              <div class="muted"><strong>${escapeHtml(lesson.subject)}</strong> • ${escapeHtml(getGroupName(lesson.groupId))}</div>
              <div class="field">
                <label for="modal-lesson-teacher">Ustoz</label>
                <select id="modal-lesson-teacher" class="select">
                  ${teachers.map((t) => `<option value="${escapeHtml(t.id)}" ${t.id === lesson.teacherId ? "selected" : ""}>${escapeHtml(t.fullName)}</option>`).join("")}
                </select>
              </div>
              <div class="field">
                <label for="modal-lesson-type">Dars turi</label>
                ${renderLessonTypeSelect("modal-lesson-type", getLessonType(lesson))}
              </div>
              ${renderScheduleEditor("modal-lesson-sched", lesson)}
              <div class="muted" style="font-size:13px; border-top:1px solid var(--border); padding-top:12px;">
                Jadvaldan tashqari: bitta kun uchun soatni o'zgartirish yoki qo'shimcha dars (ixtiyoriy):
              </div>
              <div class="field">
                <label for="modal-lesson-date">Kun</label>
                <input id="modal-lesson-date" class="input" type="date" value="${escapeHtml(getTodayISO())}" />
              </div>
              <div class="field">
                <label for="modal-lesson-custom-time">Shu kun uchun soat (ixtiyoriy)</label>
                <input id="modal-lesson-custom-time" class="input" ${TIME24_ATTRS} />
              </div>
              <div class="modal-actions">
                <button type="button" class="btn btn-secondary" data-modal-cancel>Bekor qilish</button>
                <button type="submit" class="btn btn-primary">Saqlash</button>
              </div>
            </form>
          `
        );
        document.querySelector("[data-modal-cancel]").addEventListener("click", closeModal);
        document.getElementById("modal-lesson-form").addEventListener("submit", async (e) => {
          e.preventDefault();
          const nextTeacherId = document.getElementById("modal-lesson-teacher").value;
          const lessonType = document.getElementById("modal-lesson-type").value;
          const customDate = document.getElementById("modal-lesson-date").value;
          const customTime = normalizeTime24(document.getElementById("modal-lesson-custom-time").value);
          const sr = readScheduleEditor("modal-lesson-sched");
          if (sr.error) {
            showToast(sr.error, "error");
            return;
          }
          if (IS_SUPABASE) {
            closeModal();
            await runRemoteMutation(
              "rpc_admin_update_lesson",
              {
                p_lesson_id: lesson.id,
                p_teacher_id: nextTeacherId,
                p_default_time: sr.time,
                p_custom_date: customDate && customTime ? customDate : null,
                p_custom_time: customDate && customTime ? customTime : null,
                p_weekly_schedule: sr.schedule,
                p_once_date: sr.onceDate,
                p_lesson_type: lessonType
              },
              `Dars jadvali yangilandi: ${formatSchedule(scheduleFields(sr))}`
            );
            return;
          }
          if (nextTeacherId) lesson.teacherId = nextTeacherId;
          Object.assign(lesson, scheduleFields(sr), { lessonType });
          if (customDate && customTime) {
            if (!lesson.timeOverrides) lesson.timeOverrides = {};
            lesson.timeOverrides[customDate] = customTime;
          }
          saveDb(db);
          closeModal();
          showToast("Dars jadvali yangilandi.");
          render();
        });
      });
    });

    document.querySelectorAll("[data-delete-lesson]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const lid = btn.dataset.deleteLesson;
        const lessonToDelete = db.lessons.find((l) => l.id === lid);
        const lessonName = lessonToDelete ? lessonToDelete.subject : "Dars";
        if (!window.confirm(`"${lessonName}" darsi o'chirilsinmi?\n\nDiqqat: shu darsning BUTUN davomat tarixi ham o'chib ketadi. Bu amalni qaytarib bo'lmaydi.`)) return;
        if (IS_SUPABASE) {
          await runRemoteMutation(
            "rpc_admin_delete_lesson",
            { p_lesson_id: lid },
            "Dars o'chirildi."
          );
          return;
        }
        db.lessons = db.lessons.filter((l) => l.id !== lid);
        Object.keys(db.attendance).forEach((k) => {
          if (k.startsWith(`${lid}__`)) delete db.attendance[k];
        });
        saveDb(db);
        showToast("Dars o'chirildi.");
        render();
      });
    });

    const resetDemoBtn = document.getElementById("admin-reset-demo-btn");
    if (resetDemoBtn) {
      resetDemoBtn.addEventListener("click", () => {
        db = createSeedData();
        saveDb(db);
        showToast("Demo ma'lumotlar tiklandi.");
        render();
      });
    }
  }

  // Sync changes across open browser tabs (localStorage demo mode)
  if (!IS_SUPABASE) {
    window.addEventListener("storage", (e) => {
      if (e.key === STORAGE_KEY) {
        db = loadDb();
        render();
      } else if (e.key === SESSION_KEY) {
        currentUserId = loadSessionUserId();
        render();
      }
    });
  }

  // Sanagichlar har 20 soniyada yangilanadi (sahifa qayta chizilmaydi)
  setInterval(tickCountdowns, 20 * 1000);

  // Talaba sahifasi ustoz o'zgartirgan dars vaqtini ko'rishi uchun fonda yangilanib turadi.
  // Faqat talabalar uchun: ustoz va admin formalari yozilayotganda o'chib ketmasligi kerak.
  function autoRefreshStudent() {
    const user = getCurrentUser();
    if (!IS_SUPABASE || !user || user.role !== "student") return;
    if (document.hidden || isMutating || isBootstrapping) return;
    if (document.getElementById("modal-root")?.children.length) return;
    refreshFromSupabase({ silent: true });
  }
  setInterval(autoRefreshStudent, 2 * 60 * 1000);

  // Dars paytida tezroq (30 soniyada): ustoz talabalarning yangi belgilarini, talaba esa ustoz javobini ko'rishi uchun
  function autoRefreshAttendance() {
    const user = getCurrentUser();
    if (!IS_SUPABASE || !user || document.hidden || isMutating || isBootstrapping) return;
    if (document.getElementById("modal-root")?.children.length) return;
    const today = getTodayISO();
    if (user.role === "teacher") {
      // Ro'yxat yoki sana tanlanayotgan bo'lsa, xalaqit bermaymiz
      const busyField = document.activeElement && document.activeElement.matches("input, select");
      if (busyField || !document.querySelector('[data-attendance-open="true"]')) return;
    } else if (user.role !== "student" || !db.requests.some((r) => r.date === today && !db.attendance[getAttendanceKey(r.lessonId, today)])) {
      return;
    }
    refreshFromSupabase({ silent: true });
  }
  setInterval(autoRefreshAttendance, 30 * 1000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      tickCountdowns();
      autoRefreshStudent();
    }
  });

  if (IS_SUPABASE && sessionToken) {
    refreshFromSupabase();
  } else {
    render();
  }
})();
