/* ==========================================================================
   CountMate — Event & Birthday Countdown Tracker
   script.js
   ========================================================================== */
"use strict";

/* ---------- 1. Constants ---------- */
const STORAGE_KEY = "countmate.events.v1";
const THEME_KEY = "countmate.theme.v1";
const SEED_KEY = "countmate.seeded.v1";

const CATEGORIES = {
  birthday: { label: "Birthday", plural: "Birthdays", icon: "cake", color: "#e85c8a" },
  exam: { label: "Exam", plural: "Exams", icon: "book", color: "#4f7cf7" },
  festival: { label: "Festival", plural: "Festivals", icon: "sparkles", color: "#f2a13b" },
  deadline: { label: "Deadline", plural: "Deadlines", icon: "clock", color: "#e0574f" },
  other: { label: "Other", plural: "Other", icon: "pin", color: "#2fb3a3" }
};

const MS_DAY = 86400000;

/* ---------- 2. Element cache ---------- */
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const els = {
  html: document.documentElement,
  header: $("#siteHeader"),
  headerDateText: $("#headerDateText"),
  themeToggle: $("#themeToggle"),
  themeIconUse: $("#themeIconUse"),
  nextUpCard: $("#nextUpCard"),
  statTotal: $("#statTotal"),
  statToday: $("#statToday"),
  statWeek: $("#statWeek"),
  statPast: $("#statPast"),
  visibleCount: $("#visibleCount"),
  searchInput: $("#searchInput"),
  clearSearch: $("#clearSearch"),
  sortSelect: $("#sortSelect"),
  filterChips: $("#filterChips"),
  eventList: $("#eventList"),
  eventDialog: $("#eventDialog"),
  eventForm: $("#eventForm"),
  eventDialogTitle: $("#eventDialogTitle"),
  eventDialogSubtitle: $("#eventDialogSubtitle"),
  titleField: $("#titleField"),
  titleInput: $("#eventTitle"),
  titleError: $("#titleError"),
  dateField: $("#dateField"),
  dateInput: $("#eventDate"),
  dateError: $("#dateError"),
  timeInput: $("#eventTime"),
  notesInput: $("#eventNotes"),
  repeatInput: $("#eventRepeat"),
  eventSubmitText: $("#eventSubmit span"),
  confirmDialog: $("#confirmDialog"),
  confirmEventName: $("#confirmEventName"),
  confirmDeleteBtn: $("#confirmDeleteBtn"),
  toastStack: $("#toastStack")
};

/* ---------- 3. State ---------- */
const state = {
  events: [],
  category: "all",
  search: "",
  sort: "soonest",
  editingId: null,
  pendingDeleteId: null,
  lastDeleted: null,
  seeded: false,
  todayKey: ""
};

let countdownFinished = false;

/* ---------- 4. Small helpers ---------- */
const pad2 = (value) => String(value).padStart(2, "0");

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (char) => {
    const map = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return map[char];
  });

const debounce = (fn, wait = 140) => {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
};

const storage = {
  get(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  set(key, value) {
    try { localStorage.setItem(key, value); return true; } catch { return false; }
  },
  remove(key) {
    try { localStorage.removeItem(key); } catch { /* ignore */ }
  }
};

const uid = () => {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return `ev-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
};

/* ---------- 5. Date utilities ---------- */
function toISODate(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function isValidISODate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (month < 1 || month > 12) return false;
  return day >= 1 && day <= daysInMonth(year, month);
}

function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

function buildDate(year, month, day, hours = 0, minutes = 0) {
  // Clamp 29 February to 28 February in non-leap years.
  const safeDay = Math.min(day, daysInMonth(year, month));
  return new Date(year, month - 1, safeDay, hours, minutes, 0, 0);
}

function dayNumber(date) {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / MS_DAY);
}

function diffInDays(date, now = new Date()) {
  return dayNumber(date) - dayNumber(now);
}

function splitDuration(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60
  };
}

function formatTime(value) {
  if (!value) return "";
  const [hours, minutes] = value.split(":").map(Number);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit"
  }).format(date);
}

function formatEventDate(occurrence, event) {
  const weekday = new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(occurrence);
  const dayMonth = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(occurrence);
  const year = event.repeatYearly ? "" : ` ${occurrence.getFullYear()}`;
  const time = event.time ? ` · ${formatTime(event.time)}` : " · All day";
  return `${weekday}, ${dayMonth}${year}${time}`;
}

function formatHeaderDate(date) {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric"
  }).format(date);
}

function relativeText(info) {
  if (info.status === "today") return "Today";
  if (info.status === "past") {
    const days = Math.abs(info.diff);
    return days === 1 ? "Yesterday" : `${days} days ago`;
  }
  if (info.diff === 1) return "Tomorrow";
  return `In ${info.diff} days`;
}

/* ---------- 6. Event calculations ---------- */
function getOccurrence(event, now = new Date()) {
  const [year, month, day] = event.date.split("-").map(Number);
  const [hours, minutes] = event.time ? event.time.split(":").map(Number) : [0, 0];

  if (!event.repeatYearly) {
    return buildDate(year, month, day, hours, minutes);
  }

  const currentYear = now.getFullYear();
  let occurrence = buildDate(currentYear, month, day, hours, minutes);
  if (dayNumber(occurrence) < dayNumber(now)) {
    occurrence = buildDate(currentYear + 1, month, day, hours, minutes);
  }
  return occurrence;
}

function getEventInfo(event, now = new Date()) {
  const occurrence = getOccurrence(event, now);
  const diff = diffInDays(occurrence, now);
  const status = diff < 0 ? "past" : diff === 0 ? "today" : "upcoming";
  const remaining = Math.max(0, occurrence.getTime() - now.getTime());
  return { occurrence, target: occurrence.getTime(), diff, status, remaining };
}

/* ---------- 7. Storage & sample data ---------- */
function normalizeEvent(raw) {
  if (!raw || typeof raw !== "object") return null;

  const title = String(raw.title || "").trim().slice(0, 70);
  const date = isValidISODate(raw.date) ? raw.date : null;
  if (!title || !date) return null;

  const category = Object.prototype.hasOwnProperty.call(CATEGORIES, raw.category) ? raw.category : "other";
  const time = typeof raw.time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.time) ? raw.time : "";
  const id = typeof raw.id === "string" && /^[\w-]{1,64}$/.test(raw.id) ? raw.id : uid();
  const createdAt = Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : Date.now();

  return {
    id,
    title,
    date,
    time,
    category,
    repeatYearly: Boolean(raw.repeatYearly),
    notes: String(raw.notes || "").trim().slice(0, 160),
    createdAt
  };
}

function saveEvents() {
  const saved = storage.set(STORAGE_KEY, JSON.stringify(state.events));
  if (!saved) {
    showToast("Couldn't save changes — your browser blocked local storage.", { type: "danger" });
  }
}

function loadEvents() {
  const raw = storage.get(STORAGE_KEY);

  if (raw === null) {
    if (storage.get(SEED_KEY)) return [];
    state.seeded = true;
    const samples = createSampleEvents();
    storage.set(SEED_KEY, "1");
    storage.set(STORAGE_KEY, JSON.stringify(samples));
    return samples;
  }

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeEvent).filter(Boolean);
  } catch {
    return [];
  }
}

function createSampleEvents() {
  const offsetDate = (days) => {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return toISODate(date);
  };
  const now = Date.now();

  return [
    {
      id: uid(),
      title: "Winter Lights Festival",
      date: offsetDate(0),
      time: "18:30",
      category: "festival",
      repeatYearly: false,
      notes: "Riverside Park · meet everyone at the north gate.",
      createdAt: now - 4000
    },
    {
      id: uid(),
      title: "Project Report Submission",
      date: offsetDate(3),
      time: "23:59",
      category: "deadline",
      repeatYearly: false,
      notes: "Upload the final PDF and the source archive before midnight.",
      createdAt: now - 3000
    },
    {
      id: uid(),
      title: "Aarav's Birthday",
      date: offsetDate(9),
      time: "",
      category: "birthday",
      repeatYearly: true,
      notes: "Order the blueberry cake and call him first thing in the morning.",
      createdAt: now - 2000
    },
    {
      id: uid(),
      title: "Data Structures Final Exam",
      date: offsetDate(16),
      time: "09:30",
      category: "exam",
      repeatYearly: false,
      notes: "Units 1–5 · Hall B · bring your student ID and a spare pen.",
      createdAt: now - 1000
    }
  ];
}

/* ---------- 8. Theme ---------- */
function applyTheme(theme) {
  const nextTheme = theme === "dark" ? "dark" : "light";
  els.html.dataset.theme = nextTheme;
  storage.set(THEME_KEY, nextTheme);

  const isDark = nextTheme === "dark";
  els.themeIconUse.setAttribute("href", isDark ? "#icon-sun" : "#icon-moon");
  els.themeToggle.setAttribute("aria-label", isDark ? "Switch to light theme" : "Switch to dark theme");

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", isDark ? "#0b0d18" : "#f4f5fb");
}

function initTheme() {
  const saved = storage.get(THEME_KEY);
  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  applyTheme(saved || (prefersDark ? "dark" : "light"));
}

/* ---------- 9. Ticker ---------- */
function countdownTemplate(target, isHero = false) {
  return `
    <div class="countdown${isHero ? " countdown--hero" : ""}" data-target="${target}">
      <div class="cd-block"><span class="cd-value" data-unit="days">00</span><span class="cd-label">Days</span></div>
      <div class="cd-block"><span class="cd-value" data-unit="hours">00</span><span class="cd-label">Hours</span></div>
      <div class="cd-block"><span class="cd-value" data-unit="minutes">00</span><span class="cd-label">Mins</span></div>
      <div class="cd-block"><span class="cd-value" data-unit="seconds">00</span><span class="cd-label">Secs</span></div>
    </div>`;
}

function updateCountdowns() {
  const now = Date.now();
  $$("[data-target]").forEach((node) => {
    const target = Number(node.dataset.target);
    if (!Number.isFinite(target)) return;
    if (target <= now) countdownFinished = true;
    const parts = splitDuration(target - now);
    $$("[data-unit]", node).forEach((unit) => {
      const key = unit.dataset.unit;
      unit.textContent = pad2(parts[key] || 0);
    });
  });
}

/* ---------- 10. Text highlighting ---------- */
function highlight(text, query) {
  const needle = String(query || "").trim();
  if (!needle) return escapeHtml(text);

  const source = String(text);
  const lowerSource = source.toLowerCase();
  const lowerNeedle = needle.toLowerCase();
  let result = "";
  let index = 0;

  while (index < source.length) {
    const found = lowerSource.indexOf(lowerNeedle, index);
    if (found === -1) {
      result += escapeHtml(source.slice(index));
      break;
    }
    result += escapeHtml(source.slice(index, found));
    result += `<mark>${escapeHtml(source.slice(found, found + needle.length))}</mark>`;
    index = found + needle.length;
  }
  return result;
}

/* ---------- 11. Filtering & sorting ---------- */
function getSortedEntries(now = new Date()) {
  const query = state.search.trim().toLowerCase();

  const entries = state.events
    .map((event) => ({ event, info: getEventInfo(event, now) }))
    .filter(({ event }) => {
      if (state.category !== "all" && event.category !== state.category) return false;
      if (!query) return true;
      const haystack = `${event.title} ${event.notes} ${CATEGORIES[event.category].label}`.toLowerCase();
      return haystack.includes(query);
    });

  const isPast = (entry) => entry.info.status === "past";

  entries.sort((a, b) => {
    switch (state.sort) {
      case "added":
        return b.event.createdAt - a.event.createdAt;
      case "title":
        return a.event.title.localeCompare(b.event.title, undefined, { sensitivity: "base" });
      case "category": {
        const categoryCompare = CATEGORIES[a.event.category].label.localeCompare(
          CATEGORIES[b.event.category].label,
          undefined,
          { sensitivity: "base" }
        );
        return categoryCompare !== 0 ? categoryCompare : a.info.target - b.info.target;
      }
      default:
        if (isPast(a) !== isPast(b)) return isPast(a) ? 1 : -1;
        return isPast(a) ? b.info.target - a.info.target : a.info.target - b.info.target;
    }
  });

  return entries;
}

/* ---------- 12. Card & group templates ---------- */
function eventCardTemplate({ event, info }) {
  const category = CATEGORIES[event.category];
  const isToday = info.status === "today";
  const isPast = info.status === "past";
  const showCelebration = isToday && info.remaining <= 0;

  let countdownMarkup;
  if (isPast) {
    countdownMarkup = `
      <div class="celebrate celebrate--past">
        <svg class="icon" aria-hidden="true"><use href="#icon-check"></use></svg>
        <span>This event has passed</span>
      </div>`;
  } else if (showCelebration) {
    countdownMarkup = `
      <div class="celebrate">
        <svg class="icon" aria-hidden="true"><use href="#icon-sparkles"></use></svg>
        <span>It's today — make it count!</span>
      </div>`;
  } else {
    countdownMarkup = countdownTemplate(info.target);
  }

  return `
    <article class="event-card${isToday ? " is-today" : ""}${isPast ? " is-past" : ""}"
      style="--event-color:${category.color}" data-id="${event.id}">
      <div class="event-card__top">
        <span class="cat-icon" aria-hidden="true">
          <svg class="icon"><use href="#icon-${category.icon}"></use></svg>
        </span>
        <div class="event-card__badges">
          ${isToday ? '<span class="badge badge--today">Today</span>' : ""}
          ${event.repeatYearly ? '<span class="badge badge--muted">Yearly</span>' : ""}
        </div>
        <div class="event-card__actions">
          <button class="icon-btn" type="button" data-action="edit" data-id="${event.id}"
            aria-label="Edit ${escapeHtml(event.title)}" title="Edit event">
            <svg class="icon" aria-hidden="true"><use href="#icon-edit"></use></svg>
          </button>
          <button class="icon-btn icon-btn--danger" type="button" data-action="delete" data-id="${event.id}"
            aria-label="Delete ${escapeHtml(event.title)}" title="Delete event">
            <svg class="icon" aria-hidden="true"><use href="#icon-trash"></use></svg>
          </button>
        </div>
      </div>

      <h3 class="event-card__title">${highlight(event.title, state.search)}</h3>

      <p class="event-card__meta">
        <svg class="icon" aria-hidden="true"><use href="#icon-calendar"></use></svg>
        <span>${escapeHtml(formatEventDate(info.occurrence, event))}</span>
      </p>

      ${event.notes ? `<p class="event-card__notes">${highlight(event.notes, state.search)}</p>` : ""}

      ${countdownMarkup}

      <div class="event-card__footer">
        <span class="cat-label"><span class="dot" aria-hidden="true"></span>${category.label}</span>
        <span class="status-pill status-pill--${info.status}">${relativeText(info)}</span>
      </div>
    </article>`;
}

function groupTemplate(key, title, entries) {
  return `
    <section class="event-group event-group--${key}" aria-label="${title}">
      <div class="event-group__head">
        <h3 class="event-group__title">${title}</h3>
        <span class="event-group__count">${entries.length}</span>
        <span class="event-group__line" aria-hidden="true"></span>
      </div>
      <div class="event-grid">
        ${entries.map(eventCardTemplate).join("")}
      </div>
    </section>`;
}

function emptyStateTemplate() {
  return `
    <div class="empty-state">
      <span class="empty-state__icon" aria-hidden="true">
        <svg class="icon"><use href="#icon-calendar"></use></svg>
      </span>
      <h3>Your calendar is waiting</h3>
      <p>Add your first birthday, exam, festival or deadline and watch its live countdown begin.</p>
      <button class="btn btn--primary" type="button" data-action="new">
        <svg class="icon" aria-hidden="true"><use href="#icon-plus"></use></svg>
        Add your first event
      </button>
    </div>`;
}

function noResultsTemplate() {
  return `
    <div class="empty-state">
      <span class="empty-state__icon" aria-hidden="true">
        <svg class="icon"><use href="#icon-search"></use></svg>
      </span>
      <h3>No events match your filters</h3>
      <p>Try a different search term or choose another category to see more countdowns.</p>
      <button class="btn btn--ghost" type="button" data-action="reset-filters">
        Clear all filters
      </button>
    </div>`;
}

/* ---------- 13. Renderers ---------- */
function renderHeaderDate() {
  els.headerDateText.textContent = formatHeaderDate(new Date());
}

function renderStats(now = new Date()) {
  let today = 0;
  let week = 0;
  let past = 0;

  state.events.forEach((event) => {
    const info = getEventInfo(event, now);
    if (info.status === "today") today += 1;
    if (info.diff > 0 && info.diff <= 7) week += 1;
    if (info.status === "past") past += 1;
  });

  els.statTotal.textContent = state.events.length;
  els.statToday.textContent = today;
  els.statWeek.textContent = week;
  els.statPast.textContent = past;
}

function renderNextUp(now = new Date()) {
  const card = els.nextUpCard;
  const entries = state.events
    .map((event) => ({ event, info: getEventInfo(event, now) }))
    .filter(({ info }) => info.status !== "past")
    .sort((a, b) => a.info.target - b.info.target);

  // Prefer today's next timed event, otherwise today's event, otherwise the soonest future event.
  const next =
    entries.find(({ info }) => info.status === "today" && info.remaining > 0) ||
    entries.find(({ info }) => info.status === "today") ||
    entries[0];

  if (!next) {
    card.classList.add("is-empty");
    card.style.removeProperty("--event-color");
    card.innerHTML = `
      <div class="next-up__inner next-up__empty">
        <span class="next-up__empty-icon" aria-hidden="true">
          <svg class="icon"><use href="#icon-calendar"></use></svg>
        </span>
        <h2>Nothing on the horizon… yet</h2>
        <p>Add a birthday, exam or festival and your next live countdown will live right here.</p>
        <button class="btn btn--light" type="button" data-action="new">
          <svg class="icon" aria-hidden="true"><use href="#icon-plus"></use></svg>
          Add an event
        </button>
      </div>`;
    return;
  }

  const { event, info } = next;
  const category = CATEGORIES[event.category];
  const isToday = info.status === "today";
  const showCelebration = info.remaining <= 0;

  card.classList.remove("is-empty");
  card.style.setProperty("--event-color", category.color);

  card.innerHTML = `
    <div class="next-up__inner">
      <div class="next-up__top">
        <span class="next-up__label">
          <span class="pulse-dot" aria-hidden="true"></span>
          ${isToday ? "Happening today" : "Next up"}
        </span>
        <span class="next-up__cat">
          <svg class="icon" aria-hidden="true"><use href="#icon-${category.icon}"></use></svg>
          ${category.label}
        </span>
      </div>

      <h2 class="next-up__title">${escapeHtml(event.title)}</h2>

      <p class="next-up__meta">
        <svg class="icon" aria-hidden="true"><use href="#icon-calendar"></use></svg>
        <span>${escapeHtml(formatEventDate(info.occurrence, event))}</span>
      </p>

      <div class="next-up__countdown">
        ${
          showCelebration
            ? `<div class="today-callout">
                 <svg class="icon" aria-hidden="true"><use href="#icon-sparkles"></use></svg>
                 <span>It's today — make it count!</span>
               </div>`
            : countdownTemplate(info.target, true)
        }
      </div>

      <div class="next-up__foot">
        <span class="next-up__rel">${relativeText(info)}${event.repeatYearly ? " · repeats yearly" : ""}</span>
        <button class="next-up__link" type="button" data-action="scroll-events">
          View all events
          <svg class="icon" aria-hidden="true"><use href="#icon-arrow-right"></use></svg>
        </button>
      </div>
    </div>`;
}

function renderFilters() {
  const counts = { all: state.events.length };
  Object.keys(CATEGORIES).forEach((key) => { counts[key] = 0; });
  state.events.forEach((event) => {
    counts[event.category] = (counts[event.category] || 0) + 1;
  });

  $$("[data-count]", els.filterChips).forEach((node) => {
    node.textContent = counts[node.dataset.count] || 0;
  });

  $$(".chip", els.filterChips).forEach((chip) => {
    const active = chip.dataset.category === state.category;
    chip.classList.toggle("is-active", active);
    chip.setAttribute("aria-pressed", String(active));
  });
}

function renderEventList(now = new Date()) {
  const entries = getSortedEntries(now);
  els.visibleCount.textContent = entries.length;

  if (state.events.length === 0) {
    els.eventList.innerHTML = emptyStateTemplate();
    return;
  }

  if (entries.length === 0) {
    els.eventList.innerHTML = noResultsTemplate();
    return;
  }

  const groups = { today: [], upcoming: [], past: [] };
  entries.forEach((entry) => groups[entry.info.status].push(entry));

  let markup = "";
  if (groups.today.length) markup += groupTemplate("today", "Happening today", groups.today);
  if (groups.upcoming.length) markup += groupTemplate("upcoming", "Upcoming", groups.upcoming);
  if (groups.past.length) markup += groupTemplate("past", "Past events", groups.past);

  els.eventList.innerHTML = markup;
}

function renderAll(now = new Date()) {
  renderHeaderDate();
  renderStats(now);
  renderNextUp(now);
  renderFilters();
  renderEventList(now);
  updateCountdowns();
}

/* ---------- 14. Toasts ---------- */
function dismissToast(toast) {
  if (!toast.isConnected || toast.classList.contains("is-leaving")) return;
  toast.classList.add("is-leaving");
  window.setTimeout(() => toast.remove(), 220);
}

function showToast(message, options = {}) {
  const {
    type = "success",
    actionLabel = null,
    onAction = null,
    duration = 4500
  } = options;

  const iconName = type === "danger" ? "trash" : type === "info" ? "sparkles" : "check";
  const toast = document.createElement("div");
  toast.className = `toast toast--${type}`;
  toast.innerHTML = `
    <span class="toast__icon" aria-hidden="true">
      <svg class="icon"><use href="#icon-${iconName}"></use></svg>
    </span>
    <span class="toast__message"></span>
    ${actionLabel ? '<button type="button" class="toast__action"></button>' : ""}
    <button type="button" class="toast__close" aria-label="Dismiss notification">
      <svg class="icon" aria-hidden="true"><use href="#icon-x"></use></svg>
    </button>`;

  toast.querySelector(".toast__message").textContent = message;

  if (actionLabel) {
    const actionButton = toast.querySelector(".toast__action");
    actionButton.textContent = actionLabel;
    actionButton.addEventListener("click", () => {
      dismissToast(toast);
      if (typeof onAction === "function") onAction();
    });
  }

  toast.querySelector(".toast__close").addEventListener("click", () => dismissToast(toast));

  els.toastStack.appendChild(toast);
  while (els.toastStack.children.length > 3) {
    els.toastStack.firstElementChild.remove();
  }

  let timer = window.setTimeout(() => dismissToast(toast), duration);
  toast.addEventListener("mouseenter", () => window.clearTimeout(timer));
  toast.addEventListener("mouseleave", () => {
    timer = window.setTimeout(() => dismissToast(toast), 1800);
  });
}

/* ---------- 15. Event form dialog ---------- */
function clearFormErrors() {
  [els.titleField, els.dateField].forEach((field) => field.classList.remove("has-error"));
  els.titleError.textContent = "";
  els.dateError.textContent = "";
}

function setFormError(field, errorElement, message) {
  field.classList.add("has-error");
  errorElement.textContent = message;
}

function openEventDialog(eventId = null) {
  const event = eventId ? state.events.find((item) => item.id === eventId) : null;
  if (eventId && !event) return;

  state.editingId = event ? event.id : null;
  els.eventForm.reset();
  clearFormErrors();

  if (event) {
    els.eventDialogTitle.textContent = "Edit event";
    els.eventDialogSubtitle.textContent = "Update the details and the countdown will adjust automatically.";
    els.eventSubmitText.textContent = "Save changes";
    els.titleInput.value = event.title;
    els.dateInput.value = event.date;
    els.timeInput.value = event.time;
    els.notesInput.value = event.notes;
    els.repeatInput.checked = event.repeatYearly;

    const categoryRadio = els.eventForm.querySelector(
      `input[name="category"][value="${event.category}"]`
    );
    if (categoryRadio) categoryRadio.checked = true;
  } else {
    els.eventDialogTitle.textContent = "Add a new event";
    els.eventDialogSubtitle.textContent = "Give it a name, pick a date and start the countdown.";
    els.eventSubmitText.textContent = "Add event";
  }

  if (!els.eventDialog.open) els.eventDialog.showModal();
  window.setTimeout(() => els.titleInput.focus(), 40);
}

function handleEventSubmit(event) {
  event.preventDefault();
  clearFormErrors();

  const title = els.titleInput.value.trim();
  const date = els.dateInput.value;
  const time = els.timeInput.value;
  const notes = els.notesInput.value.trim();
  const repeatYearly = els.repeatInput.checked;
  const categoryRadio = els.eventForm.querySelector('input[name="category"]:checked');
  const category = categoryRadio ? categoryRadio.value : "other";

  let isValid = true;

  if (title.length < 2) {
    setFormError(els.titleField, els.titleError, "Please enter a title of at least 2 characters.");
    isValid = false;
  }

  if (!isValidISODate(date)) {
    setFormError(els.dateField, els.dateError, "Please choose a valid date.");
    isValid = false;
  }

  if (!isValid) {
    const firstInvalid = els.eventForm.querySelector(".has-error input");
    if (firstInvalid) firstInvalid.focus();
    return;
  }

  const payload = { title, date, time, category, repeatYearly, notes };

  if (state.editingId) {
    const index = state.events.findIndex((item) => item.id === state.editingId);
    if (index !== -1) {
      state.events[index] = { ...state.events[index], ...payload };
      saveEvents();
      renderAll();
      showToast("Event updated successfully.", { type: "success" });
    }
  } else {
    state.events.push({
      id: uid(),
      createdAt: Date.now(),
      ...payload
    });
    saveEvents();
    renderAll();
    showToast("Event added — the countdown has started.", { type: "success" });
  }

  els.eventDialog.close();
}

/* ---------- 16. Delete & undo ---------- */
function openDeleteDialog(eventId) {
  const event = state.events.find((item) => item.id === eventId);
  if (!event) return;

  state.pendingDeleteId = event.id;
  els.confirmEventName.textContent = event.title;
  if (!els.confirmDialog.open) els.confirmDialog.showModal();
}

function deletePendingEvent() {
  const id = state.pendingDeleteId;
  const index = state.events.findIndex((item) => item.id === id);

  if (index === -1) {
    els.confirmDialog.close();
    return;
  }

  const [removed] = state.events.splice(index, 1);
  state.lastDeleted = { event: removed, index };
  state.pendingDeleteId = null;

  saveEvents();
  renderAll();
  els.confirmDialog.close();

  showToast("Event deleted.", {
    type: "danger",
    actionLabel: "Undo",
    onAction: undoDelete,
    duration: 6000
  });
}

function undoDelete() {
  if (!state.lastDeleted) return;
  const { event, index } = state.lastDeleted;
  state.events.splice(Math.min(index, state.events.length), 0, event);
  state.lastDeleted = null;
  saveEvents();
  renderAll();
  showToast("Event restored.", { type: "success" });
}

/* ---------- 17. Search, filter & sort wiring ---------- */
const renderListSoon = debounce(() => {
  renderEventList();
  updateCountdowns();
}, 150);

function resetFilters() {
  state.search = "";
  state.category = "all";
  els.searchInput.value = "";
  els.clearSearch.hidden = true;
  renderAll();
}

function scrollToEvents() {
  const section = document.getElementById("events");
  if (section) section.scrollIntoView({ behavior: "smooth", block: "start" });
}

/* ---------- 18. Global events ---------- */
document.addEventListener("click", (event) => {
  const closeButton = event.target.closest("[data-close-dialog]");
  if (closeButton) {
    const dialog = closeButton.closest("dialog");
    if (dialog) dialog.close();
    return;
  }

  const actionButton = event.target.closest("[data-action]");
  if (!actionButton) return;

  const { action, id } = actionButton.dataset;

  switch (action) {
    case "new":
      openEventDialog();
      break;
    case "edit":
      if (id) openEventDialog(id);
      break;
    case "delete":
      if (id) openDeleteDialog(id);
      break;
    case "reset-filters":
      resetFilters();
      break;
    case "scroll-events":
      scrollToEvents();
      break;
    default:
      break;
  }
});

els.themeToggle.addEventListener("click", () => {
  applyTheme(els.html.dataset.theme === "dark" ? "light" : "dark");
});

els.filterChips.addEventListener("click", (event) => {
  const chip = event.target.closest(".chip");
  if (!chip) return;
  state.category = chip.dataset.category || "all";
  renderFilters();
  renderEventList();
  updateCountdowns();
});

els.searchInput.addEventListener("input", () => {
  state.search = els.searchInput.value;
  els.clearSearch.hidden = state.search.length === 0;
  renderListSoon();
});

els.clearSearch.addEventListener("click", () => {
  state.search = "";
  els.searchInput.value = "";
  els.clearSearch.hidden = true;
  els.searchInput.focus();
  renderEventList();
  updateCountdowns();
});

els.sortSelect.addEventListener("change", () => {
  state.sort = els.sortSelect.value;
  renderEventList();
  updateCountdowns();
});

els.titleInput.addEventListener("input", () => {
  if (els.titleInput.value.trim().length >= 2) {
    els.titleField.classList.remove("has-error");
    els.titleError.textContent = "";
  }
});

els.dateInput.addEventListener("change", () => {
  if (isValidISODate(els.dateInput.value)) {
    els.dateField.classList.remove("has-error");
    els.dateError.textContent = "";
  }
});

$$("[data-quick-date]").forEach((button) => {
  button.addEventListener("click", () => {
    const date = new Date();
    const mode = button.dataset.quickDate;
    if (mode === "tomorrow") date.setDate(date.getDate() + 1);
    if (mode === "nextweek") date.setDate(date.getDate() + 7);
    els.dateInput.value = toISODate(date);
    els.dateField.classList.remove("has-error");
    els.dateError.textContent = "";
  });
});

els.eventForm.addEventListener("submit", handleEventSubmit);
els.confirmDeleteBtn.addEventListener("click", deletePendingEvent);

els.eventDialog.addEventListener("close", () => {
  state.editingId = null;
  clearFormErrors();
});

els.confirmDialog.addEventListener("close", () => {
  state.pendingDeleteId = null;
});

[els.eventDialog, els.confirmDialog].forEach((dialog) => {
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
});

document.addEventListener("keydown", (event) => {
  if (document.querySelector("dialog[open]")) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;

  const target = event.target;
  const isTyping =
    target instanceof HTMLElement &&
    (target.matches("input, textarea, select") || target.isContentEditable);
  if (isTyping) return;

  if (event.key === "/") {
    event.preventDefault();
    els.searchInput.focus();
    els.searchInput.select();
  } else if (event.key.toLowerCase() === "n") {
    event.preventDefault();
    openEventDialog();
  }
});

window.addEventListener(
  "scroll",
  () => els.header.classList.toggle("is-scrolled", window.scrollY > 8),
  { passive: true }
);

window.addEventListener("storage", (event) => {
  if (event.key === THEME_KEY && event.newValue) {
    applyTheme(event.newValue);
    return;
  }

  if (event.key === STORAGE_KEY) {
    try {
      const parsed = JSON.parse(event.newValue || "[]");
      state.events = Array.isArray(parsed) ? parsed.map(normalizeEvent).filter(Boolean) : [];
      renderAll();
    } catch {
      /* Ignore malformed data from another tab. */
    }
  }
});

/* ---------- 19. Startup ---------- */
function startClock() {
  window.setInterval(() => {
    updateCountdowns();

    if (countdownFinished) {
      countdownFinished = false;
      renderAll();
      return;
    }

    const today = toISODate(new Date());
    if (today !== state.todayKey) {
      state.todayKey = today;
      renderAll();
    }
  }, 1000);
}

function init() {
  initTheme();
  state.events = loadEvents();
  state.todayKey = toISODate(new Date());
  renderAll();
  startClock();
  els.header.classList.toggle("is-scrolled", window.scrollY > 8);

  if (state.seeded) {
    window.setTimeout(() => {
      showToast("A few sample events were added to get you started — edit or delete them anytime.", {
        type: "info",
        duration: 6500
      });
    }, 900);
  }
}

init();


