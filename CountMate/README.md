# CountMate — Event & Birthday Countdown Tracker

A responsive, single-page web application that keeps track of the moments that matter. Add birthdays, exams, festivals and deadlines, then watch a live countdown tick down in days, hours, minutes and seconds. Everything is stored privately in the browser with `localStorage` — no account, backend or internet connection required.

Built as a university web-development project using **HTML5, CSS3 and vanilla JavaScript**.

---

## Features

### Event management
- Add events with a title, date, optional time, category, notes and an optional **yearly repeat** flag.
- Edit existing events with the same form, pre-filled with the saved values.
- Delete events with a confirmation dialog and an **Undo** action in the toast notification.
- Quick-date buttons for **Today**, **Tomorrow** and **Next week**.
- Input validation with inline error messages (title length + valid date).

### Live countdowns
- Every event has a live **days / hours / minutes / seconds** countdown, updated once per second.
- A featured "Next up" card highlights the soonest event with a large countdown.
- Today's events are highlighted with a **Today** badge, a coloured ring and a celebratory message once their time arrives.
- Yearly events (birthdays and anniversaries) automatically roll over to the next occurrence. February 29 is safely clamped to February 28 in non-leap years.

### Browsing
- Grouped sections: **Happening today**, **Upcoming** and **Past events**.
- Live search across titles, notes and category names, with highlighted matches.
- Category filters with live counts: birthdays, exams, festivals, deadlines and other.
- Sorting by **soonest first**, **recently added**, **title A–Z** or **category**.
- Four overview statistics: total events, happening today, next 7 days and past events.
- Friendly empty states for a blank calendar and for search/filter combinations with no results.

### Experience
- Responsive layout for phones, tablets and desktops.
- Light and dark themes, remembered across visits and defaulting to the system preference.
- Accessible markup: keyboard navigation, visible focus rings, skip link, ARIA labels, native `<dialog>` elements and sufficient colour contrast (Lighthouse accessibility score: 100).
- Toast notifications for add, edit, delete, restore and storage errors.
- Keyboard shortcuts: <kbd>N</kbd> opens a new event, <kbd>/</kbd> focuses search.
- Multi-tab sync: when another tab changes an event, the list updates automatically.
- Subtle animations that respect `prefers-reduced-motion`.
- Four sample events are added on the very first visit so the interface can be explored immediately. They can be edited or deleted like any other event.

---

## Getting started

### Option 1 — VS Code + Live Server (recommended)
1. Download and unzip the project.
2. In VS Code choose **File → Open Folder…** and select the unzipped **`CountMate`** folder.
3. Install the **Live Server** extension. VS Code suggests it automatically thanks to `.vscode/extensions.json`.
4. Right-click `index.html` in the Explorer and choose **Open with Live Server**.
5. The app opens at `http://127.0.0.1:5500/index.html` and reloads automatically when you edit a file.

### Option 2 — Open the file directly
1. Unzip the project.
2. Double-click **`index.html`** (or right-click → *Open with* → your browser).

No installation, build step or dependencies are required.

### Option 3 — Any local development server
Some browsers restrict `localStorage` for pages opened with the `file://` protocol. If changes do not survive a refresh, serve the folder:

```bash
# Python 3
python -m http.server 8000
```

Then open <http://localhost:8000> in your browser.

---

## Using the app

| Action | How |
| --- | --- |
| Add an event | Click **New event** (or press <kbd>N</kbd>), fill in the form and save |
| Edit an event | Click the pencil icon on its card |
| Delete an event | Click the trash icon and confirm; use **Undo** in the toast if needed |
| Search | Type in the search box (or press <kbd>/</kbd>); matching text is highlighted |
| Filter | Click a category chip such as **Birthdays** or **Exams** |
| Sort | Choose soonest, recently added, title or category |
| Change theme | Click the sun/moon button in the header |
| Clear a search | Click the ✕ inside the search box, or **Clear all filters** in the empty state |

Events save automatically in the browser. Four sample events are created on the first visit so the interface can be explored immediately — edit or delete them freely.

---

## Project structure

```
CountMate/
├── .vscode/
│   └── extensions.json # Recommends the Live Server extension
├── index.html        # Page structure, SVG icon sprite, dialogs
├── style.css         # Design tokens, layout, components, dark theme, responsive rules
├── script.js         # State, date logic, rendering, CRUD, validation, storage, shortcuts
├── robots.txt        # Crawler permissions (used when hosted on a web server)
└── README.md         # Project documentation
```

| File | Responsibility |
| --- | --- |
| `index.html` | Semantic page skeleton, hero, statistics, event area, form dialog, delete dialog, toast container |
| `style.css` | All visual styling: CSS custom properties, light/dark palettes, cards, animations, breakpoints |
| `script.js` | Application logic: event model, countdown calculations, rendering, filters/search, form handling, persistence |

No frameworks, libraries or build tools are used. The only external resource is the optional Google Fonts stylesheet; the design falls back cleanly to system fonts when offline.

---

## How it works

### 1. Data model
Each event is stored as a JavaScript object:

```json
{
  "id": "2f3c9a7e-…",
  "title": "Aarav's Birthday",
  "date": "2026-12-11",
  "time": "",
  "category": "birthday",
  "repeatYearly": true,
  "notes": "Order the blueberry cake and call him first thing.",
  "createdAt": 1796211042786
}
```

All events are persisted as a JSON array under the key **`countmate.events.v1`**. The selected theme is stored under **`countmate.theme.v1`**. Data loaded from storage is sanitised and validated before use, so malformed entries are ignored instead of breaking the page.

### 2. Live countdown maths
For each event, the target date/time is converted to a timestamp. The remaining time is recalculated once per second:

```js
const totalSeconds = Math.max(0, Math.floor((target - Date.now()) / 1000));
const days    = Math.floor(totalSeconds / 86400);
const hours   = Math.floor((totalSeconds % 86400) / 3600);
const minutes = Math.floor((totalSeconds % 3600) / 60);
const seconds = totalSeconds % 60;
```

Only the text inside the countdown boxes is updated each second. The full event list is re-rendered only when data changes, when the clock crosses midnight, or when a countdown reaches zero — keeping the page efficient.

### 3. Status classification
Calendar-day differences (calculated in UTC to avoid daylight-saving errors) classify each event as **past**, **today** or **upcoming**. This keeps "Today" correct all day, even if the event's time has already passed.

### 4. Yearly events
For recurring events, the next occurrence is built from the saved month and day in the current year. If that date has already passed, the next year's occurrence is used. Feb 29 is clamped to the last valid day of the month.

### 5. Storage events
The `storage` event listener listens for changes made in other tabs. The state and view are refreshed automatically so multiple tabs stay in sync.

---

## Testing checklist

The following manual tests were performed in Chromium:

- [x] Add an event and see it appear in the correct group.
- [x] Submit the form empty / with a one-character title and verify inline errors.
- [x] Edit an event and verify the form is pre-filled and the card updates.
- [x] Delete an event, confirm the dialog, then restore it with **Undo**.
- [x] Search by title, notes and category; verify highlights and the empty result state.
- [x] Filter by each category; verify active states and counts.
- [x] Change each sort mode and verify ordering.
- [x] Verify countdown values tick every second.
- [x] Verify yearly events roll to the next occurrence.
- [x] Verify a past-dated event appears under **Past events**.
- [x] Toggle light/dark themes and check contrast and persistence.
- [x] Use <kbd>N</kbd>, <kbd>/</kbd>, <kbd>Esc</kbd> and the dialog buttons with the keyboard.
- [x] Test layouts at 320 px, 375 px, 768 px, 1000 px and 1440 px with no horizontal overflow.
- [x] Run Lighthouse in both themes: Accessibility 100, Best Practices 100, no console errors.

---

## Browser support

Built for current versions of Chrome, Edge and Firefox. Behaviour was tested in Chromium with Lighthouse (Accessibility 100, Best Practices 100, no console errors). The project uses modern CSS (`color-mix()`, custom properties) and the native `<dialog>` element, so evergreen browsers are recommended.

---

## Known limitations

- Data is stored per browser and per origin. Clearing site data or using private browsing removes saved events.
- Opening the project with `file://` may disable `localStorage` in some browsers; use a local server for guaranteed persistence.
- Recurring events repeat every year only — weekly/monthly repetition is not included.
- There is no backend, login or cloud sync; this is intentional so the app remains private and dependency-free.

---

## Possible future enhancements

- Import/export events as JSON or calendar (`.ics`) files.
- Browser notifications and email reminders.
- Weekly and monthly recurrence, plus custom reminder offsets.
- Drag-and-drop reordering and a calendar month view.
- Optional cloud sync with user accounts.

---

## Author

Prepared for university submission. Replace this section with your name, student ID, course and submission date.

**Project:** CountMate — Event & Birthday Countdown Tracker  
**Stack:** HTML5 · CSS3 · Vanilla JavaScript  
**Storage:** Browser `localStorage`
