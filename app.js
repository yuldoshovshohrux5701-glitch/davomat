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
      attendance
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
    ? { settings: { absenceThresholdPercent: 20 }, groups: [], users: [], lessons: [], attendance: {} }
    : loadDb();
  let currentUserId = IS_SUPABASE ? null : loadSessionUserId();
  let sessionToken = IS_SUPABASE ? loadToken() : null;
  let remoteCurrentUser = null;
  let isBootstrapping = Boolean(IS_SUPABASE && sessionToken);
  let isMutating = false;

  function applyBootstrap(data) {
    remoteCurrentUser = data.currentUser || null;
    db = {
      settings: data.settings || { absenceThresholdPercent: 20 },
      groups: Array.isArray(data.groups) ? data.groups : [],
      users: Array.isArray(data.users) ? data.users : [],
      lessons: Array.isArray(data.lessons) ? data.lessons : [],
      attendance: data.attendance && typeof data.attendance === "object" ? data.attendance : {}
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
    try {
      const data = await callRpc("rpc_get_bootstrap", { p_token: sessionToken });
      applyBootstrap(data);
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
    // Teacher state
    teacherTab: "today",
    teacherScheduleLessonId: "",
    teacherScheduleMonth: getCurrentMonthISO(),
    teacherAttendanceLessonId: "",
    teacherAttendanceDate: getTodayISO(),
    teacherDraftTime: "",
    teacherDraftRecords: {},
    teacherDraftKey: "",
    teacherReportLessonId: "",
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

  function getEffectiveTime(lesson, dateStr) {
    if (!lesson) return "09:00";
    if (lesson.timeOverrides && lesson.timeOverrides[dateStr]) {
      return {
        time: lesson.timeOverrides[dateStr],
        isCustom: true
      };
    }
    return {
      time: lesson.defaultTime || "09:00",
      isCustom: false
    };
  }

  function getAttendanceKey(lessonId, dateStr) {
    return `${lessonId}__${dateStr}`;
  }

  function computeMonthlyStatsForStudent(studentId, monthStr, filterLessonId = "all") {
    const threshold = Number(db.settings?.absenceThresholdPercent ?? 20);
    let total = 0;
    let present = 0;
    let excused = 0;
    let absent = 0;

    Object.values(db.attendance).forEach((entry) => {
      if (!entry || !entry.date || !entry.date.startsWith(monthStr)) return;
      if (filterLessonId !== "all" && entry.lessonId !== filterLessonId) return;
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

  function getStudentAttendanceEntries(studentId, monthStr) {
    const entries = [];
    Object.values(db.attendance).forEach((entry) => {
      if (!entry || !entry.date || !entry.date.startsWith(monthStr)) return;
      const status = entry.records ? entry.records[studentId] : undefined;
      if (!status) return;
      const lesson = db.lessons.find((l) => l.id === entry.lessonId);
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

    const todayItems = lessons
      .map((l) => ({
        lesson: l,
        ...getEffectiveTime(l, todayStr)
      }))
      .sort((a, b) => a.time.localeCompare(b.time));

    const primaryToday = todayItems[0];

    // Upcoming 14 days (starting from tomorrow)
    const upcomingDays = [];
    for (let i = 1; i <= 14; i++) {
      upcomingDays.push(addDays(todayStr, i));
    }

    return `
      <div class="today-hero">
        <div>
          <span class="today-hero-tag">${escapeHtml(formatUzDate(todayStr))} • ${escapeHtml(formatUzWeekday(todayStr))}</span>
          <div class="today-hero-time">Bugun, soat ${escapeHtml(primaryToday.time)}</div>
          <div class="today-hero-sub">
            ${escapeHtml(primaryToday.lesson.subject)} • Ustoz: ${escapeHtml(getUserName(primaryToday.lesson.teacherId))} • Guruh: ${escapeHtml(getGroupName(student.groupId))}
          </div>
        </div>
        ${todayItems.length > 1 ? `
          <div class="today-lessons-pills">
            ${todayItems.map((item) => `
              <div class="today-lesson-chip">
                <strong>Soat ${escapeHtml(item.time)}</strong>
                <span>${escapeHtml(item.lesson.subject)}</span>
              </div>
            `).join("")}
          </div>
        ` : ""}
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Keyingi kunlar jadvali</div>
            <div class="card-subtitle">Darslar har kuni o'tiladi. Ustoz soatni o'zgartirgan kunlarda yangi soat ko'rinadi, qolgan kunlarda odatiy soat turadi.</div>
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
              ${upcomingDays.map((dateStr) => {
                return lessons.map((l) => {
                  const eff = getEffectiveTime(l, dateStr);
                  return `
                    <tr>
                      <td><strong>${escapeHtml(formatUzShortDate(dateStr))}</strong></td>
                      <td>${escapeHtml(formatUzWeekday(dateStr))}</td>
                      <td>${escapeHtml(l.subject)}</td>
                      <td>${escapeHtml(getUserName(l.teacherId))}</td>
                      <td><strong>${escapeHtml(eff.time)}</strong></td>
                      <td>
                        ${eff.isCustom
                          ? `<span class="badge badge-primary">Ustoz o'zgartirgan</span>`
                          : `<span class="badge badge-neutral">Odatiy soat</span>`
                        }
                      </td>
                    </tr>
                  `;
                }).join("");
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderStudentAttendance(student) {
    const entries = getStudentAttendanceEntries(student.id, ui.studentMonth);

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

        ${entries.length === 0 ? `
          <div class="empty-state">${escapeHtml(formatUzMonth(ui.studentMonth))} oyi uchun hozircha davomat qayd etilmagan.</div>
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
    const stats = computeMonthlyStatsForStudent(student.id, ui.studentMonth);
    const lessons = getStudentLessons(student);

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

        ${stats.isOverThreshold ? `
          <div class="alert alert-danger" style="margin-bottom:16px;">
            <strong>Diqqat! Qoldirish foizingiz (${stats.missedPercent}%) belgilangan ${stats.threshold}% chegarasidan oshgan.</strong>
            <span>Sababli: ${stats.excused} • Sababsiz: ${stats.absent}</span>
          </div>
        ` : ""}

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
              ${lessons.map((l) => {
                const s = computeMonthlyStatsForStudent(student.id, ui.studentMonth, l.id);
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

  function renderStudentDashboard(student) {
    if (ui.studentTab === "attendance") return renderStudentAttendance(student);
    if (ui.studentTab === "report") return renderStudentMonthlyReport(student);
    return renderStudentSchedule(student);
  }

  // ==================== TEACHER VIEWS ====================
  function ensureTeacherSelections(teacher) {
    const lessons = getTeacherLessons(teacher.id);
    if (lessons.length === 0) return lessons;
    if (!lessons.some((l) => l.id === ui.teacherScheduleLessonId)) {
      ui.teacherScheduleLessonId = lessons[0].id;
    }
    if (!lessons.some((l) => l.id === ui.teacherAttendanceLessonId)) {
      ui.teacherAttendanceLessonId = lessons[0].id;
    }
    if (!lessons.some((l) => l.id === ui.teacherReportLessonId)) {
      ui.teacherReportLessonId = lessons[0].id;
    }
    return lessons;
  }

  function renderTeacherTodayAndSchedule(teacher) {
    const lessons = ensureTeacherSelections(teacher);
    const todayStr = getTodayISO();

    if (lessons.length === 0) {
      return `
        <div class="card">
          <div class="empty-state">Sizga hali birorta guruh va dars biriktirilmagan. Admin bilan bog'laning.</div>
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
            <div class="card-subtitle">Darslar har kuni tayyor turadi. Zarur bo'lsa, istalgan darsdan to'g'ridan-to'g'ri davomatga o'ting.</div>
          </div>
        </div>

        <div class="schedule-grid">
          ${lessons.map((l) => {
            const eff = getEffectiveTime(l, todayStr);
            const studentsCount = getStudentsByGroup(l.groupId).length;
            const savedToday = Boolean(db.attendance[getAttendanceKey(l.id, todayStr)]);
            return `
              <div class="day-card today">
                <div class="day-card-top">
                  <span class="badge badge-primary">${escapeHtml(getGroupName(l.groupId))}</span>
                  <span class="badge ${savedToday ? "badge-success" : "badge-warning"}">
                    ${savedToday ? "Davomat saqlangan" : "Kutilmoqda"}
                  </span>
                </div>
                <div style="font-weight:700; font-size:15px;">${escapeHtml(l.subject)}</div>
                <div class="day-card-time">Soat ${escapeHtml(eff.time)}</div>
                <div class="muted" style="font-size:12.5px;">
                  ${studentsCount} nafar talaba • ${eff.isCustom ? "Bugun maxsus soat" : "Odatiy soat"}
                </div>
                <button type="button" class="btn btn-primary btn-sm" data-go-attendance="${escapeHtml(l.id)}">
                  Davomat belgilash
                </button>
              </div>
            `;
          }).join("")}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Kunlik dars soatlarini boshqarish</div>
            <div class="card-subtitle">Faqat o'zgargan kunlar uchun boshlanish soatini kiriting. Qolgan kunlarda odatiy soat (${escapeHtml(activeLesson.defaultTime)}) ko'rinadi.</div>
          </div>
          <div class="toolbar-group">
            <div class="field">
              <label for="teacher-sch-lesson">Dars / Guruh</label>
              <select id="teacher-sch-lesson" class="select">
                ${lessons.map((l) => `
                  <option value="${escapeHtml(l.id)}" ${l.id === activeLesson.id ? "selected" : ""}>
                    ${escapeHtml(getGroupName(l.groupId))} — ${escapeHtml(l.subject)}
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

        <form id="teacher-default-time-form" class="alert alert-info" style="margin-bottom:16px;">
          <div>
            <strong>Odatiy (oxirgi belgilangan) soat: ${escapeHtml(activeLesson.defaultTime)}</strong>
            <div style="font-size:12px;">Alohida soat kiritilmagan barcha kunlarda shu vaqt ko'rinadi.</div>
          </div>
          <div class="flex-gap">
            <input id="teacher-default-time-input" class="input" type="time" value="${escapeHtml(activeLesson.defaultTime)}" required style="width:130px;" />
            <button type="submit" class="btn btn-primary btn-sm">Odatiy soatni saqlash</button>
          </div>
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
                    <td class="mono"><strong>${escapeHtml(eff.time)}</strong></td>
                    <td>
                      ${eff.isCustom
                        ? `<span class="badge badge-primary">Maxsus soat</span>`
                        : `<span class="badge badge-neutral">Odatiy</span>`
                      }
                    </td>
                    <td>
                      <div class="flex-gap">
                        <input type="time" class="input" value="${escapeHtml(eff.time)}" data-day-time-input="${escapeHtml(dateStr)}" style="width:125px; height:32px;" />
                        <button type="button" class="btn btn-secondary btn-sm" data-save-day-time="${escapeHtml(dateStr)}">Saqlash</button>
                        ${eff.isCustom ? `
                          <button type="button" class="btn btn-danger btn-sm" data-clear-day-time="${escapeHtml(dateStr)}">Odatiyga qaytarish</button>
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
    const existing = db.attendance[key];
    const eff = getEffectiveTime(lesson, dateStr);
    ui.teacherDraftTime = existing ? existing.time : eff.time;
    const students = getStudentsByGroup(lesson.groupId);
    const records = {};
    students.forEach((s) => {
      records[s.id] = existing?.records?.[s.id] || "Keldi";
    });
    ui.teacherDraftRecords = records;
  }

  function renderTeacherAttendance(teacher) {
    const lessons = ensureTeacherSelections(teacher);
    if (lessons.length === 0) {
      return `<div class="card"><div class="empty-state">Sizga dars biriktirilmagan.</div></div>`;
    }

    const lesson = lessons.find((l) => l.id === ui.teacherAttendanceLessonId) || lessons[0];
    const dateStr = ui.teacherAttendanceDate || getTodayISO();
    syncTeacherAttendanceDraft(lesson, dateStr);

    const students = getStudentsByGroup(lesson.groupId);
    const existing = db.attendance[getAttendanceKey(lesson.id, dateStr)];

    return `
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Davomat belgilash</div>
            <div class="card-subtitle">Dars va sanani tanlang. Saqlashda sana va dars soati avtomatik yoziladi.</div>
          </div>
          ${existing ? `<span class="badge badge-success">Avval saqlangan (${escapeHtml(existing.time)})</span>` : `<span class="badge badge-warning">Hali saqlanmagan</span>`}
        </div>

        <div class="toolbar" style="margin-bottom:18px;">
          <div class="toolbar-group">
            <div class="field">
              <label for="att-lesson-select">Dars va guruh</label>
              <select id="att-lesson-select" class="select">
                ${lessons.map((l) => `
                  <option value="${escapeHtml(l.id)}" ${l.id === lesson.id ? "selected" : ""}>
                    ${escapeHtml(getGroupName(l.groupId))} — ${escapeHtml(l.subject)}
                  </option>
                `).join("")}
              </select>
            </div>
            <div class="field">
              <label for="att-date-input">Sana</label>
              <input id="att-date-input" class="input" type="date" value="${escapeHtml(dateStr)}" />
            </div>
            <div class="field">
              <label for="att-time-input">Dars boshlanish soati</label>
              <input id="att-time-input" class="input" type="time" value="${escapeHtml(ui.teacherDraftTime)}" />
            </div>
          </div>

          <div class="flex-gap">
            <button type="button" id="mark-all-present-btn" class="btn btn-secondary">Hammasini "Keldi" qilish</button>
            <button type="button" id="save-attendance-btn" class="btn btn-primary">Davomatni saqlash</button>
          </div>
        </div>

        ${students.length === 0 ? `
          <div class="empty-state">Bu guruhda hozircha talabalar yo'q.</div>
        ` : `
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Talaba F.I.Sh.</th>
                  <th>Login</th>
                  <th>Holat (Keldi / Kelmadi / Sababli)</th>
                </tr>
              </thead>
              <tbody>
                ${students.map((st, idx) => {
                  const currentStatus = ui.teacherDraftRecords[st.id] || "Keldi";
                  return `
                    <tr>
                      <td>${idx + 1}</td>
                      <td><strong>${escapeHtml(st.fullName)}</strong></td>
                      <td class="mono muted">${escapeHtml(st.login)}</td>
                      <td>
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
    const lessons = ensureTeacherSelections(teacher);
    if (lessons.length === 0) {
      return `<div class="card"><div class="empty-state">Sizga dars biriktirilmagan.</div></div>`;
    }

    const lesson = lessons.find((l) => l.id === ui.teacherReportLessonId) || lessons[0];
    const students = getStudentsByGroup(lesson.groupId);
    const threshold = Number(db.settings?.absenceThresholdPercent ?? 20);

    const rows = students.map((st) => ({
      student: st,
      stats: computeMonthlyStatsForStudent(st.id, ui.teacherReportMonth, lesson.id)
    }));
    const flaggedCount = rows.filter((r) => r.stats.isOverThreshold).length;

    return `
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Guruh oylik hisobi — ${escapeHtml(getGroupName(lesson.groupId))}</div>
            <div class="card-subtitle">Fan: ${escapeHtml(lesson.subject)} • Chegara: ${threshold}% (oshgan talabalar qizil rangda ajratiladi)</div>
          </div>
          <div class="toolbar-group">
            <div class="field">
              <label for="rep-lesson-select">Dars / Guruh</label>
              <select id="rep-lesson-select" class="select">
                ${lessons.map((l) => `
                  <option value="${escapeHtml(l.id)}" ${l.id === lesson.id ? "selected" : ""}>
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

  function renderTeacherDashboard(teacher) {
    if (ui.teacherTab === "attendance") return renderTeacherAttendance(teacher);
    if (ui.teacherTab === "report") return renderTeacherReport(teacher);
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
        <td>${u.role === "student" ? escapeHtml(getGroupName(u.groupId)) : "—"}</td>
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
                      <button type="button" class="btn btn-danger btn-sm" data-delete-group="${escapeHtml(g.id)}">O'chirish</button>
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
            <div class="card-subtitle">Guruh, ustoz va odatiy boshlanish soatini biriktiring. Har bir kun jadvalda tayyor turadi.</div>
          </div>
        </div>

        <form id="admin-add-lesson-form" class="form-row" style="margin-bottom:18px; align-items:flex-end;">
          <div class="field">
            <label for="new-lesson-subject">Fan nomi</label>
            <input id="new-lesson-subject" class="input" type="text" placeholder="Masalan: Sun'iy intellekt" required />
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
          <div class="field">
            <label for="new-lesson-time">Odatiy soat</label>
            <input id="new-lesson-time" class="input" type="time" value="14:00" required />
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
                <th>Odatiy soat</th>
                <th>Maxsus o'zgartirilgan kunlar</th>
                <th>Amallar</th>
              </tr>
            </thead>
            <tbody>
              ${db.lessons.map((l) => {
                const overrideEntries = Object.entries(l.timeOverrides || {}).sort((a, b) => a[0].localeCompare(b[0]));
                return `
                  <tr>
                    <td><strong>${escapeHtml(l.subject)}</strong></td>
                    <td><span class="badge badge-primary">${escapeHtml(getGroupName(l.groupId))}</span></td>
                    <td>${escapeHtml(getUserName(l.teacherId))}</td>
                    <td class="mono"><strong>${escapeHtml(l.defaultTime)}</strong></td>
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
    return renderAdminUsers(admin);
  }

  // ==================== SHELL ====================
  function getNavItems(role) {
    if (role === "student") {
      return [
        { id: "schedule", label: "Jadval", tabKey: "studentTab" },
        { id: "attendance", label: "Mening davomatim", tabKey: "studentTab" },
        { id: "report", label: "Oylik hisob", tabKey: "studentTab" }
      ];
    }
    if (role === "teacher") {
      return [
        { id: "today", label: "Bugungi darslar", tabKey: "teacherTab" },
        { id: "attendance", label: "Davomat belgilash", tabKey: "teacherTab" },
        { id: "report", label: "Guruh hisobi", tabKey: "teacherTab" }
      ];
    }
    return [
      { id: "users", label: "Foydalanuvchilar", tabKey: "adminTab" },
      { id: "schedule", label: "Guruhlar va jadval", tabKey: "adminTab" }
    ];
  }

  function renderAppShell(user) {
    const navItems = getNavItems(user.role);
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
                <span class="nav-icon">•</span>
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

    if (user.role === "student") bindStudentEvents();
    else if (user.role === "teacher") bindTeacherEvents(user);
    else if (user.role === "admin") bindAdminEvents(user);
  }

  function bindStudentEvents() {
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

  function bindTeacherEvents(teacher) {
    // Go to attendance from Today's cards
    document.querySelectorAll("[data-go-attendance]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ui.teacherAttendanceLessonId = btn.dataset.goAttendance;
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
    const defForm = document.getElementById("teacher-default-time-form");
    if (defForm) {
      defForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const lesson = db.lessons.find((l) => l.id === ui.teacherScheduleLessonId);
        const input = document.getElementById("teacher-default-time-input");
        if (!lesson || !input.value) return;
        if (IS_SUPABASE) {
          await runRemoteMutation(
            "rpc_teacher_set_default_time",
            { p_lesson_id: lesson.id, p_time: input.value },
            `Odatiy dars soati ${input.value} ga yangilandi.`
          );
          return;
        }
        lesson.defaultTime = input.value;
        saveDb(db);
        showToast(`Odatiy dars soati ${lesson.defaultTime} ga yangilandi.`);
        render();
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
            `${formatUzShortDate(dateStr)} odatiy soatga qaytarildi.`
          );
          return;
        }
        if (!lesson.timeOverrides) return;
        delete lesson.timeOverrides[dateStr];
        saveDb(db);
        showToast(`${formatUzShortDate(dateStr)} odatiy soatga qaytarildi.`);
        render();
      });
    });

    // Attendance tab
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
    const attTime = document.getElementById("att-time-input");
    if (attTime) {
      attTime.addEventListener("change", (e) => {
        ui.teacherDraftTime = e.target.value;
      });
    }
    document.querySelectorAll("[data-student-status]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const studentId = btn.dataset.studentStatus;
        const statusVal = btn.dataset.statusValue;
        ui.teacherDraftRecords[studentId] = statusVal;
        render();
      });
    });
    const markAllBtn = document.getElementById("mark-all-present-btn");
    if (markAllBtn) {
      markAllBtn.addEventListener("click", () => {
        Object.keys(ui.teacherDraftRecords).forEach((sid) => {
          ui.teacherDraftRecords[sid] = "Keldi";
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
        const timeStr = (document.getElementById("att-time-input")?.value) || ui.teacherDraftTime || lesson.defaultTime;

        if (IS_SUPABASE) {
          await runRemoteMutation(
            "rpc_teacher_save_attendance",
            {
              p_lesson_id: lesson.id,
              p_date: dateStr,
              p_time: timeStr,
              p_records: { ...ui.teacherDraftRecords }
            },
            `${formatUzDate(dateStr)} (${timeStr}) davomati muvaffaqiyatli saqlandi.`
          );
          return;
        }

        // If teacher changed the time right on the attendance form, keep override in sync
        if (!lesson.timeOverrides) lesson.timeOverrides = {};
        if (timeStr !== lesson.defaultTime) {
          lesson.timeOverrides[dateStr] = timeStr;
        } else {
          delete lesson.timeOverrides[dateStr];
        }

        const key = getAttendanceKey(lesson.id, dateStr);
        db.attendance[key] = {
          lessonId: lesson.id,
          date: dateStr,
          time: timeStr,
          teacherId: teacher.id,
          updatedAt: new Date().toISOString(),
          records: { ...ui.teacherDraftRecords }
        };
        saveDb(db);
        showToast(`${formatUzDate(dateStr)} (${timeStr}) davomati muvaffaqiyatli saqlandi.`);
        render();
      });
    }

    // Report tab
    const repLesson = document.getElementById("rep-lesson-select");
    if (repLesson) {
      repLesson.addEventListener("change", (e) => {
        ui.teacherReportLessonId = e.target.value;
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
              <div class="modal-actions">
                <button type="button" class="btn btn-secondary" data-modal-cancel>Bekor qilish</button>
                <button type="submit" class="btn btn-primary">Saqlash</button>
              </div>
            </form>
          `
        );
        document.querySelector("[data-modal-cancel]").addEventListener("click", closeModal);
        document.getElementById("modal-edit-user-form").addEventListener("submit", async (e) => {
          e.preventDefault();
          const fullName = document.getElementById("edit-user-name").value.trim();
          const login = document.getElementById("edit-user-login").value.trim();
          const groupId = isStudent ? document.getElementById("edit-user-group").value : null;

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
              { p_user_id: target.id, p_full_name: fullName, p_login: login, p_group_id: groupId },
              `${fullName} ma'lumotlari yangilandi.`
            );
            return;
          }
          target.fullName = fullName;
          target.login = login;
          if (isStudent) target.groupId = groupId;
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
        const defaultTime = document.getElementById("new-lesson-time").value || "14:00";
        if (!subject || !groupId || !teacherId) {
          showToast("Guruh va ustoz mavjudligini tekshiring.", "error");
          return;
        }
        if (IS_SUPABASE) {
          await runRemoteMutation(
            "rpc_admin_create_lesson",
            {
              p_subject: subject,
              p_group_id: groupId,
              p_teacher_id: teacherId,
              p_default_time: defaultTime
            },
            `"${subject}" darsi jadvalga qo'shildi.`
          );
          return;
        }
        db.lessons.push({
          id: uid("les"),
          subject,
          groupId,
          teacherId,
          defaultTime,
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
                <label for="modal-lesson-default">Odatiy boshlanish soati</label>
                <input id="modal-lesson-default" class="input" type="time" value="${escapeHtml(lesson.defaultTime)}" required />
              </div>
              <div class="field">
                <label for="modal-lesson-date">Alohida kun (ixtiyoriy)</label>
                <input id="modal-lesson-date" class="input" type="date" value="${escapeHtml(getTodayISO())}" />
              </div>
              <div class="field">
                <label for="modal-lesson-custom-time">Shu kun uchun soat (ixtiyoriy)</label>
                <input id="modal-lesson-custom-time" class="input" type="time" />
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
          const nextDefaultTime = document.getElementById("modal-lesson-default").value || lesson.defaultTime;
          const customDate = document.getElementById("modal-lesson-date").value;
          const customTime = document.getElementById("modal-lesson-custom-time").value;
          if (IS_SUPABASE) {
            closeModal();
            await runRemoteMutation(
              "rpc_admin_update_lesson",
              {
                p_lesson_id: lesson.id,
                p_teacher_id: nextTeacherId,
                p_default_time: nextDefaultTime,
                p_custom_date: customDate && customTime ? customDate : null,
                p_custom_time: customDate && customTime ? customTime : null
              },
              "Dars jadvali yangilandi."
            );
            return;
          }
          if (nextTeacherId) lesson.teacherId = nextTeacherId;
          lesson.defaultTime = nextDefaultTime;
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

  if (IS_SUPABASE && sessionToken) {
    refreshFromSupabase();
  } else {
    render();
  }
})();
