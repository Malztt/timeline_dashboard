# Timeline Dashboard — API Contract (`API_CONTRACT.md`)

All endpoints live under `/api/*`, accept/return UTF-8 JSON (except file upload/download), and persist directly to SQLite (`data/timeline.db`).

## Error Format
All `4xx` / `5xx` JSON responses use:
```json
{
  "error": "Human-readable error message",
  "details": "Optional validation details"
}
```

---

## 1. Board (Full State & Settings)

### `GET /api/board`
Returns the complete timeline board: settings, ordered projects, and each project's ordered items. Auto-seeds SQLite from `data/seed-timeline70.json` if the DB is empty.

**Response `200 OK`:**
```json
{
  "board": {
    "title": "Timeline แผนการสอบคัดเลือก ทอ. ประจำปีงบประมาณ 2570",
    "leftHeader": "Timeline",
    "rightHeader": "ข้อมูล ณ",
    "months": ["ต.ค.69", "พ.ย.69", "ธ.ค.69", "ม.ค.70", "ก.พ.70", "มี.ค.70", "เม.ย.70", "พ.ค.70", "มิ.ย.70", "ก.ค.70", "ส.ค.70", "ก.ย.70"],
    "notes": ["* หมายเหตุ ...", "กล่องสีขาว ...", "ช่องเลื่อนฐานะ ..."],
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  "projects": [
    {
      "id": "uuid",
      "sortOrder": 0,
      "title": "การสอบคัดเลือกโครงการช้างเผือก\nประจำปีการศึกษา 2570\n(จำนวน 30 คน)",
      "color": "#329EC6",
      "asOfDate": "1/12/2569",
      "items": [
        {
          "id": "uuid",
          "projectId": "uuid",
          "startMonth": 1,
          "endMonth": 2,
          "sortOrder": 0,
          "dateLabel": "27 ต.ค.69 – 22 พ.ย.69",
          "title": "รับสมัครทาง INTERNET",
          "type": "range",
          "customColor": null
        }
      ]
    }
  ]
}
```

### `PATCH /api/board`
Partially updates board metadata (title, headers, month labels, footer notes, floating `titleBox`, `pageBreaks`, `fontFamily`, `fontScale`).

**Request Body (all fields optional):**
```json
{
  "title": "string",
  "leftHeader": "string",
  "rightHeader": "string",
  "months": ["string (1..24 items)"],
  "notes": ["string"],
  "titleBox": {
    "x": 28,
    "y": 0.6,
    "width": 44,
    "fontSize": 18,
    "bgColor": "#0F172A",
    "textColor": "#FFFFFF",
    "align": "center"
  },
  "pageBreaks": ["project-id-starting-page-2"],
  "fontFamily": "thsarabunpsk | sarabun | prompt | kanit | noto-sans-thai | ibm-plex-sans-thai",
  "fontScale": 100,
  "projectFontScale": 100,
  "leftColWidth": 15
}
```
- Validation: `fontFamily` (optional) must be one of `'thsarabunpsk' | 'sarabun' | 'prompt' | 'kanit' | 'noto-sans-thai' | 'ibm-plex-sans-thai'` (defaults to `'thsarabunpsk'`). `fontScale` (optional, controls month headers / event cards / footer) and `projectFontScale` (optional, controls the leftmost `Timeline` column header & project titles independently) must be finite numbers between `75` and `150` (defaults to `100`). `leftColWidth` (optional, percentage width of the leftmost `Timeline` column) must be a finite number between `10` and `30` (defaults to `15`). If `months` is provided, 1..24 non-empty strings. If `notes` is provided, array of strings. If `pageBreaks` is provided, array of non-empty project IDs. If `titleBox` is provided, validate numeric bounds (`x`: `0..95`, `y`: `0..95`, `width`: `15..100`, `fontSize`: `11..32`), valid `#RRGGBB` hex colors (`bgColor`, `textColor`), and `align` in `'left' | 'center' | 'right'`.

**Response `200 OK`:**
```json
{ "board": { ...BoardSettings } }
```

---

## 2. Projects (Swimlanes)

### `POST /api/projects`
Creates a new project at the end of the board (or at optional `sortOrder`).

**Request Body:**
```json
{
  "title": "ชื่อโครงการใหม่\n(จำนวน 20 อัตรา)",
  "color": "#329EC6",
  "asOfDate": "1/12/2569"
}
```
- Validation: `title` must be a non-empty string. `color` defaults to `"#93C5FD"` if omitted (must be valid `#RRGGBB` hex if provided). `asOfDate` defaults to `""`.

**Response `201 Created`:**
```json
{ "project": { "id": "uuid", "sortOrder": 9, "title": "...", "color": "#329EC6", "asOfDate": "1/12/2569", "items": [] } }
```

### `PATCH /api/projects/:id`
Updates a project's `title`, `color`, `asOfDate`, and/or `verticalAlign` (`'top' | 'middle' | 'bottom'`).

**Request Body (all fields optional):**
```json
{
  "title": "string",
  "color": "#RRGGBB",
  "asOfDate": "string",
  "verticalAlign": "top | middle | bottom"
}
```

**Response `200 OK`:**
```json
{ "project": { ...ProjectWithoutItems } }
```
Returns `404` if project `id` does not exist.

### `PATCH /api/projects/align`
Sets `verticalAlign` (`'top' | 'middle' | 'bottom'`) for all projects in one atomic update.

**Request Body:**
```json
{
  "verticalAlign": "top | middle | bottom"
}
```

**Response `200 OK`:**
```json
{ "verticalAlign": "top" }
```

### `DELETE /api/projects/:id`
Deletes a project and cascades deletion of all its `timeline_items`, then normalizes remaining projects' `sort_order` (`0..N-1`).

**Response `200 OK`:**
```json
{ "deletedId": "uuid" }
```
Returns `404` if project `id` does not exist.

### `PATCH /api/projects/reorder`
Reorders projects by an explicit ordered array of project IDs.

**Request Body:**
```json
{
  "orderedIds": ["uuid-1", "uuid-2", "..."]
}
```
- Validation: `orderedIds` must be a non-empty array of strings. Updates `sort_order = index` inside a transaction.

**Response `200 OK`:**
```json
{ "orderedIds": ["uuid-1", "uuid-2", "..."] }
```

---

## 3. Timeline Items (Event Cards)

### `POST /api/items`
Creates a new event card in a project.

**Request Body:**
```json
{
  "projectId": "uuid",
  "startMonth": 3,
  "endMonth": 3,
  "dateLabel": "5 ธ.ค.",
  "title": "สอบวิชาการ",
  "type": "normal",
  "customColor": null
}
```
- Validation:
  - `projectId` must exist in `projects` (else `404`).
  - `startMonth` and `endMonth` integers in `1..12`, with `endMonth >= startMonth`.
  - `type` must be one of `'normal' | 'range' | 'meeting'` (defaults to `'range'` if `endMonth > startMonth`, else `'normal'`). Draft/`tentative` type is removed.
  - `dateLabel` or `title` must have at least one non-empty value.
  - `sortOrder` automatically assigned as `max(sort_order) + 1` in that `(projectId, startMonth)` unless explicitly provided.

**Response `201 Created`:**
```json
{ "item": { ...TimelineItem } }
```

### `PATCH /api/items/:id`
Updates an event card's fields (including moving to another project or changing month span).

**Request Body (all fields optional):**
```json
{
  "projectId": "uuid",
  "startMonth": 1,
  "endMonth": 2,
  "sortOrder": 0,
  "dateLabel": "string",
  "title": "string",
  "type": "normal | range | meeting | tentative",
  "customColor": "#RRGGBB or null"
}
```
- Validation: ensures final `1 <= startMonth <= endMonth <= 12`. If `projectId` changes, verifies target project exists (`404` otherwise).

**Response `200 OK`:**
```json
{ "item": { ...TimelineItem } }
```

### `DELETE /api/items/:id`
Deletes an event card.

**Response `200 OK`:**
```json
{ "deletedId": "uuid" }
```
Returns `404` if item `id` does not exist.

### `PATCH /api/items/move`
Atomic Drag & Drop move / reorder / span resize endpoint.

**Request Body:**
```json
{
  "itemId": "uuid",
  "targetProjectId": "uuid",
  "targetStartMonth": 4,
  "targetEndMonth": 5,
  "targetIndex": 0
}
```
- `targetEndMonth` is optional: if omitted, preserves the item's existing duration (`duration = oldEnd - oldStart`, clamped to `Math.min(12, targetStartMonth + duration)`).
- `targetIndex` is optional (0-based insertion index among sibling items in `(targetProjectId, targetStartMonth)`). If omitted, appends to the end.
- Executed inside a single SQLite transaction: updates the moved item's `project_id`, `start_month`, `end_month`, and re-indexes `sort_order` cleanly (`0, 1, 2, ...`) for the destination bucket (and source bucket if moved across buckets).

**Response `200 OK`:**
```json
{
  "item": { ...UpdatedTimelineItem },
  "affectedProjectIds": ["sourceProjectId", "targetProjectId"]
}
```

---

## 4. Excel Import / Export & Reset

### `POST /api/import-excel`
Imports an `.xlsx` file (`multipart/form-data`, field name `file`) formatted like `-REV2-Timeline70`.
- Parses row 1 headers (`leftHeader`, 12 months `B1:M1`, `rightHeader`), merged project blocks in column A, background colors, `ข้อมูล ณ` in column N, event cells & merged multi-month cells, card colors (`#F4B183` -> `meeting`, `#FFF2CC` -> `tentative`, merged -> `range`), and footer notes below the last project block.
- Replaces all rows in `board_settings`, `projects`, and `timeline_items` inside one transaction.

**Response `200 OK`:**
Returns the same payload shape as `GET /api/board`.
Returns `400` if no valid `.xlsx` file is uploaded or no projects could be parsed.

### `GET /api/export-excel`
Generates and streams a styled `.xlsx` workbook configured for **A3 Landscape, Fit to 1 Page Wide × 1 Page Tall**.
- Response headers:
  - `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`
  - `Content-Disposition: attachment; filename="Timeline-Dashboard-A3.xlsx"`

### `POST /api/reset`
Resets the database back to `data/seed-timeline70.json` inside a transaction.

**Response `200 OK`:**
Returns the same payload shape as `GET /api/board`.

---

## 5. Multi-Timeline Boards Hub & Sync Version Header

### `GET /api/boards`
Lists all timeline boards ordered by `sortOrder ASC`, enriched with lightweight summary metadata for the **Timeline Card Hub** landing screen.

**Response `200 OK`:**
```json
{
  "boards": [
    {
      "id": "default",
      "tabName": "Timeline หลัก",
      "title": "Timeline แผนการสอบคัดเลือก ทอ. ประจำปีงบประมาณ 2570",
      "sortOrder": 0,
      "updatedAt": "2026-12-02T03:00:00.000Z",
      "projectCount": 9,
      "itemCount": 105,
      "previewColors": ["#329EC6", "#1DA0A8", "#98D1A9", "#D9A05B", "#FFD966", "#FED6D0"],
      "monthRange": "ต.ค.69 – ก.ย.70"
    }
  ]
}
```
- `previewColors`: up to 6 project colors (`project.color`) ordered by `project.sortOrder ASC`.
- `monthRange`: formatted from first and last non-empty labels in `months` (`"${first} – ${last}"`), or `""` if empty.

### `POST /api/boards`
Creates a new timeline board (`mode: "blank" | "copy" | "seed"`, optional `name`, optional `sourceBoardId`, optional `months`).
- `months` (optional): array of column labels (in UI, always generated as **12 consecutive Thai Month/BE Year labels** starting from the chosen Start Month & BE Year, e.g., `ต.ค. 2569` → `["ต.ค.69", "พ.ย.69", ..., "ก.ย.70"]`, or `เม.ย. 2570` → `["เม.ย.70", ..., "มี.ค.71"]`).
  - In `blank` mode: replaces the default 12 month headers with `months` when supplied.
  - In `copy` / `seed` mode: if `months` is supplied, replaces the 12 month headers cleanly.
Returns `201 Created` with `{ "board": BoardSummary }` (including `projectCount`, `itemCount`, `previewColors`, `monthRange`).

### `PATCH /api/boards/:id`
Renames a board's `tabName`. Returns `200 OK` with `{ "board": BoardSummary }` (enriched).

### `DELETE /api/boards/:id`
Deletes a board and its projects/items (blocks deleting the last remaining board with `400`).

### `GET /api/board/version?boardId=...`
Returns `{ "updatedAt": string, "realtimeEnabled": boolean }`. If the requested `boardId` does not exist, falls back to the first available board's `updatedAt` (never returns a fresh `new Date().toISOString()` on every call).

### Sync Version Header (`x-board-updated-at`)
All board/project/item mutating routes (`PATCH /api/board`, `POST/PATCH/DELETE /api/projects*`, `POST/PATCH/DELETE /api/items*`, `POST /api/import-excel`, `POST /api/reset`) MUST return the latest board `updatedAt` ISO timestamp in the `x-board-updated-at` HTTP response header so the originating client immediately syncs its known version and avoids self-echo polling reloads.
