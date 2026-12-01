# Timeline Dashboard — Technical Specification (`SPEC.md`)

## 1. Overview
A print-first **A3 Landscape Fiscal Year Timeline Dashboard** built with **Next.js (App Router, TypeScript)**, **Tailwind CSS**, and **SQLite (`better-sqlite3`)**.

Designed specifically to replace manual Excel timeline formatting (based on `-REV2-Timeline70 -ปีงบประมาณ 70-.xlsx`), enabling users to:
1. **Print all 12 fiscal months on a single A3 Landscape page (`420mm × 297mm`)** with crisp vector typography, preserved background colors, and automatic fit-to-1-page scaling.
2. **Add, remove, and reorder projects (swimlanes)** freely.
3. **Edit every piece of text on the board** — board title, column headers (`Timeline`, 12 month labels, `ข้อมูล ณ`), project titles/details/colors/`ข้อมูล ณ`, event cards, and footer notes.
4. **Freely move and resize event cards** via Drag & Drop (across months, reordering inside a month, across projects, and adjusting multi-month spans).
5. **Import from / Export to `.xlsx` (Excel)** and **Reset to initial FY70 seed data** at any time.

---

## 2. Tech Stack & Folder Structure
- **Framework:** Next.js 15 (App Router, React 19, TypeScript)
- **Styling:** Tailwind CSS v4 (`@tailwindcss/postcss`) + custom `@media print` A3 rules
- **Database:** SQLite via `better-sqlite3` stored at `data/timeline.db` (auto-initialized & auto-seeded from `data/seed-timeline70.json` on first request if empty)
- **Drag & Drop:** `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`
- **Excel I/O:** `exceljs`
- **Icons:** `lucide-react`
- **Thai Font:** `Sarabun` via `next/font/google` (clean Thai legibility even at 6.5–8pt on A3 print)

```
/Users/maz/OpenBot/Shared/timeline-dashboard/
├── SPEC.md
├── API_CONTRACT.md
├── package.json
├── next.config.ts
├── tsconfig.json
├── postcss.config.mjs
├── data/
│   ├── seed-timeline70.json     # Initial 9 projects, 105 items, 3 notes from FY70 Excel
│   └── timeline.db              # SQLite database (auto-created, gitignored)
└── src/
    ├── types/
    │   └── timeline.ts          # Shared TypeScript interfaces
    ├── lib/
    │   ├── db.ts                # SQLite singleton, schema init, seed loader
    │   ├── validation.ts        # Request body validators
    │   └── excel.ts             # Excel import parser & A3-styled export builder
    ├── app/
    │   ├── layout.tsx           # Root layout + Sarabun font + Thai metadata
    │   ├── globals.css          # Tailwind + exact A3 Landscape print CSS
    │   ├── page.tsx             # Main Timeline Dashboard page
    │   └── api/
    │       ├── board/route.ts
    │       ├── projects/route.ts
    │       ├── projects/reorder/route.ts
    │       ├── projects/[id]/route.ts
    │       ├── items/route.ts
    │       ├── items/move/route.ts
    │       ├── items/[id]/route.ts
    │       ├── import-excel/route.ts
    │       ├── export-excel/route.ts
    │       └── reset/route.ts
    └── components/
        ├── Toolbar.tsx
        ├── TimelineBoard.tsx
        ├── ProjectRow.tsx
        ├── EventCard.tsx
        ├── ItemModal.tsx
        ├── ProjectModal.tsx
        └── FooterNotes.tsx
```

---

## 3. Database Schema (SQLite)

### Table: `board_settings` (singleton row `id = 1`)
| Column | Type | Notes |
|---|---|---|
| `id` | `INTEGER PRIMARY KEY CHECK (id = 1)` | Always `1` |
| `title` | `TEXT NOT NULL` | Floating title box text (can be empty to hide) |
| `left_header` | `TEXT NOT NULL` | Left column header (default: `"Timeline"`) |
| `right_header` | `TEXT NOT NULL` | Legacy field (not displayed; 13-col layout removes the last column) |
| `months_json` | `TEXT NOT NULL` | JSON array of exactly 12 strings (e.g. `["ต.ค.69", ..., "ก.ย.70"]`) |
| `notes_json` | `TEXT NOT NULL` | JSON array of footer note strings |
| `title_box_json` | `TEXT NOT NULL` | JSON `TitleBoxConfig`: `{ x, y, width, fontSize, bgColor, textColor, align }` (`x`/`y`/`width` in `%` of board canvas) |
| `page_breaks_json` | `TEXT NOT NULL DEFAULT '[]'` | JSON array of `projectId` strings indicating manual A3 page breaks ("start a new A3 sheet BEFORE this project") |
| `updated_at` | `TEXT NOT NULL` | ISO-8601 timestamp |

### Table: `projects`
| Column | Type | Notes |
|---|---|---|
| `id` | `TEXT PRIMARY KEY` | UUID string (`crypto.randomUUID()`) |
| `sort_order` | `INTEGER NOT NULL` | 0-based display order |
| `title` | `TEXT NOT NULL` | Multiline project name & quota details |
| `color` | `TEXT NOT NULL` | Hex background color (e.g. `#329EC6`) |
| `as_of_date` | `TEXT NOT NULL DEFAULT ''` | Optional legacy metadata (not shown as a table column) |
| `vertical_align` | `TEXT NOT NULL DEFAULT 'middle'` | `'top' \| 'middle' \| 'bottom'` vertical text alignment in project column |
| `created_at` | `TEXT NOT NULL` | ISO-8601 timestamp |
| `updated_at` | `TEXT NOT NULL` | ISO-8601 timestamp |

### Table: `timeline_items`
| Column | Type | Notes |
|---|---|---|
| `id` | `TEXT PRIMARY KEY` | UUID string |
| `project_id` | `TEXT NOT NULL` | `REFERENCES projects(id) ON DELETE CASCADE` |
| `start_month` | `INTEGER NOT NULL` | `1`..`12` (1 = first month column, 12 = last month column) |
| `end_month` | `INTEGER NOT NULL` | `1`..`12`, must satisfy `end_month >= start_month` |
| `sort_order` | `INTEGER NOT NULL` | 0-based vertical order within the project/month |
| `date_label` | `TEXT NOT NULL DEFAULT ''` | Bold date header line (e.g. `"27 ต.ค.69 – 22 พ.ย.69"`) |
| `title` | `TEXT NOT NULL DEFAULT ''` | Event description (multiline allowed) |
| `type` | `TEXT NOT NULL` | `'normal' \| 'range' \| 'meeting'` (no `tentative`/draft type) |
| `custom_color` | `TEXT` | Optional custom hex background color override (`null` uses type default) |
| `created_at` | `TEXT NOT NULL` | ISO-8601 timestamp |
| `updated_at` | `TEXT NOT NULL` | ISO-8601 timestamp |

**Foreign keys:** `PRAGMA foreign_keys = ON;` and `PRAGMA journal_mode = WAL;` must be set on connection open.

---

## 4. Card Type Visual Mapping
| `type` | Default Fill | Border | Meaning |
|---|---|---|---|
| `normal` | `#FFFFFF` | `#CBD5E1` | กำหนดการปกติ |
| `range` | `#FFFFFF` | `#334155` (elevated floating box) | ช่วงรับสมัคร / กิจกรรมข้ามเดือน (floats above uniform 12-month grid across `startMonth..endMonth`) |
| `meeting` | `#F4B183` | `#C26D32` | ประชุม |

*Note: Draft / tentative (`*` yellow) type has been removed per user requirement.* If `customColor` is set on an item, it overrides the default fill color.

---

## 5. Core Feature Requirements & UX Behavior

### 5.1 A3 Landscape Print, Auto-Fit Column Widths, 70% Scale Floor & Multi-Page Pagination (Top Priority)
- CSS `@page { size: A3 landscape; margin: 6mm; }`
- Printable canvas area per sheet = **`408mm × 285mm`** (A3 `420×297mm` minus `6mm` margin on each side).
- **13 columns total (last `ข้อมูล ณ` column removed):**
  - Left column (`Timeline` / Project info): ~`15%`
  - **12 Month columns (`ต.ค.69` – `ก.ย.70`) — Content-Aware Auto-Fit Widths (default):**
    - Instead of forcing all 12 months to equal width, compute each month column's relative `fr` weight from the **longest text line inside that month column across all projects** (considering single-month cards and the month header, with a compact minimum weight for empty months like `ส.ค.70`/`ก.ย.70`, e.g., empty month `~0.85fr` vs dense/long-text month up to `~3.2fr`).
    - All rows (table header, every project's uniform 12-month grid, and every project's floating spanning overlay layer) share the **exact same `gridTemplateColumns` string** so every vertical divider stays 100% aligned top-to-bottom.
    - Also offer a quick toolbar toggle between **คอลัมน์ตามข้อความ (Auto-Fit)** (default) and **คอลัมน์เท่ากัน**.
- **70% Minimum Scale Floor + Automatic Multi-Page A3 Break (`อย่าเกิน 70%`):**
  - Never shrink the print/preview scale below **`70%` (`MIN_A3_SCALE = 0.70`)** so Thai text always stays legible on A3 paper/PDF!
  - Compute width-compensated `fitScale` in `[0.70, 1.00]`:
    - If the entire board fits vertically within 1 A3 page (`<= 285mm`) at some `scale >= 0.70`, render cleanly on **1 single A3 page** (`100%` width).
    - If even at `scale = 0.70` the board height exceeds 1 A3 page, **lock scale at `70%` (`0.70`)** and paginate cleanly onto **2+ A3 landscape pages** (never clip content!).
    - In `@media print`: keep `width: calc(408mm / var(--a3-print-scale, 1))`, set `height: auto !important; overflow: visible !important;`, and apply `break-inside: avoid; page-break-inside: avoid;` on each `ProjectRow` and `FooterNotes` so no project swimlane is ever split mid-row across pages.
    - In **A3 Preview Mode**: display clear page-break indicator lines / page count badge (e.g., `A3: 74% · พอดี 1 หน้า` or `A3: 70% (ขั้นต่ำ) · 2 หน้า`) so the user sees exact page splits before printing/saving PDF.
- **Floating Multi-Month Spanning Boxes (`endMonth > startMonth`):**
  - The 12 month columns render as one uniform grid with continuous full-height vertical column borders across the entire project row.
  - Multi-month spanning cards float **above/over** the uniform 12-month grid (`z-10`, subtle drop shadow, crisp border, spanning exact month columns `startMonth..endMonth` via an overlay grid layer using the exact same `gridTemplateColumns`), while the underlying cells reserve clean top clearance (`padding-top`) only in the lanes needed so single-month cards stack cleanly underneath without ever being covered AND the 12-month table dividers remain 100% uniform!
- **Floating Draggable Title Box (`titleBox`):**
  - The board title is a **floating box** positioned over the board canvas (`x%`, `y%`, `width%`, `fontSize`, `bgColor`, `textColor`, `align`) with a subtle header zone above the table so it starts cleanly centered at the top without overlapping data — and users can **drag it freely anywhere** on the board (even into empty month areas), **resize its width** via right-edge handle, click to **edit text inline**, and adjust font size/color/alignment/reset position via a compact floating mini-toolbar (hidden on print).
  - Persists via `PATCH /api/board` (`titleBox`) and renders at the exact same relative position on Edit Mode, A3 Preview, and `@media print`.
- **Auto-Fit 1 Page A3:**
  - Support two viewing modes in the toolbar:
    1. **โหมดแก้ไข (Edit Mode):** Comfortable full-width interactive editing with drag & drop, inline editing, and hover controls.
    2. **โหมดพรีวิว A3 (A3 Print Preview):** Shows the exact `408mm × 285mm` paper sheet centered on a subtle gray desk background, with a live **"Auto-Fit 1 หน้า A3"** scale factor (automatically computes `scale = Math.min(1, targetHeight / naturalHeight)` and displays the scale % badge, e.g., `92% — พอดี 1 หน้า A3`).
  - When the user clicks **"พิมพ์ A3 / PDF"** (`window.print()`):
    - Automatically applies the computed A3 1-page fit scale so the entire table + header + footer notes fit on **exactly 1 A3 landscape page** without breaking onto page 2.
    - Hides toolbar, add/delete/drag buttons, modals, and hover borders (`print:hidden`).
    - Forces `print-color-adjust: exact; -webkit-print-color-adjust: exact;` so all project colors and card colors print faithfully.

### 5.2 Add / Remove / Reorder Projects
- **Add Project (`+ เพิ่มโครงการ`):** Opens `ProjectModal` with multiline title/quota text, curated pastel/vivid color swatches + custom hex picker, and `ข้อมูล ณ` (defaults to today's Thai Buddhist Era date, e.g. `1/12/2569`).
- **Edit Project:** Click/edit button on any project cell opens `ProjectModal` (or inline edit) to change text, color, or `ข้อมูล ณ`.
- **Delete Project:** Delete button with confirmation dialog (cascades all items in that project).
- **Reorder Projects:** Up/Down arrow buttons on each project row (and/or drag handle) call `PATCH /api/projects/reorder`.

### 5.3 Edit Every Text on the Board
- **Board title:** Click directly to inline-edit; persists via `PATCH /api/board`.
- **Table headers (`Timeline`, 12 month labels, `ข้อมูล ณ`):** Click any header cell to inline-edit; persists via `PATCH /api/board`.
- **Project cell & `ข้อมูล ณ` cell:** Click to edit text/color/date; persists via `PATCH /api/projects/:id`.
- **Event cards:** Click any card to edit `dateLabel`, `title`, `type`, `customColor`, `startMonth`, `endMonth`, or move to another project; persists via `PATCH /api/items/:id`. Plus quick delete button inside the modal.
- **Footer notes:** Click any footer line to inline-edit, `+ เพิ่มหมายเหตุ` to add a line, or delete a line; persists via `PATCH /api/board`.

### 5.4 Free Drag & Drop Movement + Span Adjustment
- Users can **drag any event card freely**:
  - To **any month column (1..12)** within the same project.
  - To **any other project row** and month.
  - To **reorder vertically** among cards in the same month column.
- When moving a multi-month spanning card (duration `D = endMonth - startMonth`) to target month `M`, preserve its span width clamped to month 12 (`newStart = M`, `newEnd = Math.min(12, M + D)`).
- Quick span controls (`◀` / `▶` on card hover or inside `ItemModal`) let users effortlessly expand/shrink a card across adjacent months (e.g., turning a 1-month card into a 2-month spanning bar).
- Every drag/drop or resize updates UI optimistically and persists via `PATCH /api/items/move` (with rollback + Thai error toast if API fails).

### 5.5 Filtering, Excel Import/Export, Reset
- **Quick Filters (Edit Mode):** Search text, filter by event type (`ทั้งหมด / กำหนดการปกติ / ข้ามเดือน / ประชุม / รอยืนยัน *`), filter by specific project. Printing can either print all or the currently visible projects (default: show clear indicator if a filter is active).
- **Import Excel (`.xlsx`):** Upload an `.xlsx` file matching the `Timeline70` matrix format → parses headers, merged project blocks, colors, spanning cells, and footer notes → replaces board data in SQLite and reloads.
- **Export Excel (`.xlsx`):** Downloads a styled `.xlsx` file configured for **A3 Landscape, Fit to 1 Page Wide × 1 Page Tall**, preserving all colors, merged project cells, spanning event bars, and footer notes.
- **Reset to FY70 Seed:** Confirmation dialog → resets DB back to `data/seed-timeline70.json`.

---

## 6. Acceptance Criteria
1. Opening `/` loads all **9 projects, 105 items, 12 months, and 3 footer notes** from SQLite on first run (auto-seeded from `data/seed-timeline70.json`).
2. Refreshing the page preserves every created/edited/deleted/moved project, item, header, and footer note in `data/timeline.db`.
3. Adding a project, editing its name/color/`ข้อมูล ณ`, reordering projects, and deleting a project all persist cleanly.
4. Clicking any header (`Timeline`, month 1–12, `ข้อมูล ณ`), board title, or footer note allows inline editing and persists on Enter/blur.
5. Dragging an event card to another month, another project, or reordering within the same month updates smoothly and persists after reload.
6. Multi-month cards (e.g., `27 ต.ค.69 – 22 พ.ย.69` across months 1–2, `16 ก.พ.70 – 22 เม.ย.70` across months 5–7) render spanning cleanly across their exact month columns.
7. A3 Print Preview mode displays all 12 months + all 9 projects + footer notes inside a single A3 landscape frame (`408×285mm`) with auto-fit scaling, and `@media print` hides all editing chrome and fits on 1 A3 landscape page.
8. Excel Export returns a valid `.xlsx` file; Excel Import parses `-REV2-Timeline70 -ปีงบประมาณ 70-.xlsx` without error.
9. `npm run build` and `npx tsc --noEmit` succeed with zero TypeScript or build errors.
