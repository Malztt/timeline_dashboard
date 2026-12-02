import ExcelJS from 'exceljs';
import {
  DEFAULT_TITLE_BOX,
  ITEM_TYPE_STYLES,
  type BoardResponse,
  type ItemType,
  type VerticalAlign,
} from '@/types/timeline';
import type {
  ReplaceBoardInput,
  SeedItemInput,
  SeedProjectInput,
} from '@/lib/db';
import {
  getBoardFontOption,
  normalizeBoardFontScale,
  normalizeLeftColWidth,
} from '@/lib/fonts';

const DEFAULT_MONTHS = [
  'ต.ค.69',
  'พ.ย.69',
  'ธ.ค.69',
  'ม.ค.70',
  'ก.พ.70',
  'มี.ค.70',
  'เม.ย.70',
  'พ.ค.70',
  'มิ.ย.70',
  'ก.ค.70',
  'ส.ค.70',
  'ก.ย.70',
];

const DEFAULT_BOARD_TITLE = 'Timeline แผนการสอบคัดเลือก ทอ. ประจำปีงบประมาณ 2570';

interface MergeRange {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

function colLettersToNumber(letters: string): number {
  let num = 0;
  for (let i = 0; i < letters.length; i++) {
    num = num * 26 + (letters.charCodeAt(i) - 64);
  }
  return num;
}

function parseCellAddress(addr: string): { row: number; col: number } | null {
  const match = /^([A-Z]+)(\d+)$/i.exec(addr.trim());
  if (!match) return null;
  return {
    col: colLettersToNumber(match[1].toUpperCase()),
    row: parseInt(match[2], 10),
  };
}

function parseMergeRef(ref: string): MergeRange | null {
  const parts = ref.split(':');
  if (parts.length !== 2) return null;
  const start = parseCellAddress(parts[0]);
  const end = parseCellAddress(parts[1]);
  if (!start || !end) return null;
  return {
    top: Math.min(start.row, end.row),
    bottom: Math.max(start.row, end.row),
    left: Math.min(start.col, end.col),
    right: Math.max(start.col, end.col),
  };
}

function extractCellText(cell: ExcelJS.Cell): string {
  const val = cell.value;
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (val instanceof Date) {
    const d = val.getUTCDate();
    const m = val.getUTCMonth() + 1;
    const y = val.getUTCFullYear() + 543;
    return `${d}/${m}/${y}`;
  }
  if (typeof val === 'object') {
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((part) => part.text ?? '').join('');
    }
    if ('result' in val && val.result !== undefined && val.result !== null) {
      return String(val.result);
    }
    if ('text' in val && typeof val.text === 'string') {
      return val.text;
    }
  }
  return '';
}

function extractCellHexColor(cell: ExcelJS.Cell): string | null {
  const fill = cell.fill;
  if (!fill || fill.type !== 'pattern' || fill.pattern === 'none') return null;
  const fg = fill.fgColor;
  if (!fg || !fg.argb) return null;
  const argb = fg.argb.toUpperCase();
  if (argb.length === 8) {
    return `#${argb.slice(2)}`;
  }
  if (argb.length === 6) {
    return `#${argb}`;
  }
  return null;
}

function stripDraftMarkers(text: string): string {
  return text
    .split('\n')
    .map((line) =>
      line
        .replace(/\s*\(ร่าง\s*v\.\d+\)\s*/gi, ' ')
        .replace(/\s*\*+\s*$/g, '')
        .trimEnd()
    )
    .join('\n')
    .trim();
}

function splitDateAndTitle(rawText: string): { dateLabel: string; title: string } {
  const normalized = stripDraftMarkers(rawText.replace(/\r\n/g, '\n').trim());
  if (!normalized) {
    return { dateLabel: '', title: '' };
  }
  const lines = normalized.split('\n');
  if (lines.length === 1) {
    return { dateLabel: '', title: lines[0].trim() };
  }
  const dateLabel = stripDraftMarkers(lines[0]);
  const title = stripDraftMarkers(
    lines
      .slice(1)
      .map((l) => l.trimEnd())
      .join('\n')
  );
  return { dateLabel, title };
}

function classifyCardType(
  fillHex: string | null,
  isMergedMultiMonth: boolean
): { type: ItemType; customColor: string | null } {
  const upper = fillHex?.toUpperCase() ?? null;

  if (upper === '#F4B183') {
    return { type: 'meeting', customColor: null };
  }

  // Legacy draft/tentative yellow (#FFF2CC) is normalized to normal/range without yellow fill
  const isIgnoredFill =
    !upper || upper === '#FFFFFF' || upper === '#000000' || upper === '#FFF2CC';

  if (isMergedMultiMonth) {
    return { type: 'range', customColor: isIgnoredFill ? null : upper };
  }

  return { type: 'normal', customColor: isIgnoredFill ? null : upper };
}

function hexToArgb(hex: string): string {
  const clean = hex.replace(/^#/, '').toUpperCase();
  if (clean.length === 6) return `FF${clean}`;
  if (clean.length === 8) return clean;
  return 'FFFFFFFF';
}

function isDarkHex(hex: string): boolean {
  const clean = hex.replace(/^#/, '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.45;
}

export async function parseTimelineExcel(
  buffer: Buffer
): Promise<ReplaceBoardInput> {
  const workbook = new ExcelJS.Workbook();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await workbook.xlsx.load(buffer as any);

  const ws = workbook.worksheets[0];
  if (!ws) {
    throw new Error('ไม่พบชีตข้อมูลในไฟล์ Excel');
  }

  const merges: MergeRange[] = [];
  const rawMerges = ws.model?.merges ?? [];
  for (const ref of rawMerges) {
    const parsed = parseMergeRef(ref);
    if (parsed) merges.push(parsed);
  }

  const mergeByTopLeft = new Map<string, MergeRange>();
  const slaveCells = new Set<string>();
  for (const m of merges) {
    mergeByTopLeft.set(`${m.top}:${m.left}`, m);
    for (let r = m.top; r <= m.bottom; r++) {
      for (let c = m.left; c <= m.right; c++) {
        if (r !== m.top || c !== m.left) {
          slaveCells.add(`${r}:${c}`);
        }
      }
    }
  }

  // Detect header row (row 1 normally; if row 1 is a merged full-width title banner, use row 2)
  let headerRowNum = 1;
  let boardTitle = DEFAULT_BOARD_TITLE;
  const row1Merge = mergeByTopLeft.get('1:1');
  if (row1Merge && row1Merge.right >= 10) {
    const bannerText = extractCellText(ws.getRow(1).getCell(1)).trim();
    if (bannerText) boardTitle = bannerText;
    headerRowNum = row1Merge.bottom + 1;
  }

  const headerRow = ws.getRow(headerRowNum);
  const leftHeader = extractCellText(headerRow.getCell(1)).trim() || 'Timeline';
  const months: string[] = [];
  for (let c = 2; c <= 13; c++) {
    const label = extractCellText(headerRow.getCell(c)).trim();
    months.push(label || DEFAULT_MONTHS[c - 2]);
  }
  // Support both 13-col (A..M) and legacy 14-col (A..N) workbooks
  const hasLegacyColN = ws.columnCount >= 14;
  const rightHeader = hasLegacyColN
    ? extractCellText(headerRow.getCell(14)).trim() || 'ข้อมูล ณ'
    : 'ข้อมูล ณ';

function extractCellVerticalAlign(cell: ExcelJS.Cell): VerticalAlign {
  const v = cell.alignment?.vertical;
  if (v === 'top' || v === 'middle' || v === 'bottom') {
    return v;
  }
  return 'middle';
}

interface ProjectBlock {
    startRow: number;
    endRow: number;
    title: string;
    color: string;
    asOfDate: string;
    verticalAlign: VerticalAlign;
  }

  const projectBlocks: ProjectBlock[] = [];
  const footerNoteCandidates: number[] = [];

  let r = headerRowNum + 1;
  const maxRow = ws.rowCount;
  while (r <= maxRow) {
    const mergeA = mergeByTopLeft.get(`${r}:1`);
    const cellA = ws.getRow(r).getCell(1);
    const textA = extractCellText(cellA).trim();
    const fillA = extractCellHexColor(cellA);
    const verticalAlignA = extractCellVerticalAlign(cellA);

    if (mergeA && mergeA.left === 1 && mergeA.right === 1 && textA) {
      const asOfDate = hasLegacyColN
        ? extractCellText(ws.getRow(r).getCell(14)).trim()
        : '';
      projectBlocks.push({
        startRow: mergeA.top,
        endRow: mergeA.bottom,
        title: stripDraftMarkers(textA),
        color: fillA && fillA !== '#FFFFFF' ? fillA : '#93C5FD',
        asOfDate,
        verticalAlign: verticalAlignA,
      });
      r = mergeA.bottom + 1;
      continue;
    }

    if (!mergeA && textA) {
      let hasEventsInRow = false;
      for (let c = 2; c <= 13; c++) {
        if (extractCellText(ws.getRow(r).getCell(c)).trim()) {
          hasEventsInRow = true;
          break;
        }
      }
      const hasColoredFill = Boolean(fillA && fillA !== '#FFFFFF');

      if (hasColoredFill || hasEventsInRow) {
        const asOfDate = hasLegacyColN
          ? extractCellText(ws.getRow(r).getCell(14)).trim()
          : '';
        projectBlocks.push({
          startRow: r,
          endRow: r,
          title: stripDraftMarkers(textA),
          color: hasColoredFill && fillA ? fillA : '#93C5FD',
          asOfDate,
          verticalAlign: verticalAlignA,
        });
      } else {
        footerNoteCandidates.push(r);
      }
    } else if (mergeA && mergeA.left === 1 && mergeA.right > 1 && textA) {
      footerNoteCandidates.push(r);
      r = mergeA.bottom + 1;
      continue;
    }

    r += 1;
  }

  if (projectBlocks.length === 0) {
    throw new Error('ไม่พบข้อมูลโครงการในไฟล์ Excel (คอลัมน์ A)');
  }

  const lastProjectEndRow = projectBlocks[projectBlocks.length - 1].endRow;

  const projects: SeedProjectInput[] = projectBlocks.map((block, pIndex) => {
    const items: SeedItemInput[] = [];
    const monthOrderCounters = new Map<number, number>();

    for (let rowIdx = block.startRow; rowIdx <= block.endRow; rowIdx++) {
      const row = ws.getRow(rowIdx);
      for (let colIdx = 2; colIdx <= 13; colIdx++) {
        const key = `${rowIdx}:${colIdx}`;
        if (slaveCells.has(key)) continue;

        const cell = row.getCell(colIdx);
        const text = extractCellText(cell).trim();
        if (!text) continue;

        const merge = mergeByTopLeft.get(key);
        const startMonth = colIdx - 1;
        const endMonth = merge
          ? Math.min(12, Math.max(startMonth, merge.right - 1))
          : startMonth;
        const isMergedMultiMonth = endMonth > startMonth;

        const fillHex = extractCellHexColor(cell);
        const { type, customColor } = classifyCardType(fillHex, isMergedMultiMonth);
        const { dateLabel, title } = splitDateAndTitle(text);

        if (!dateLabel && !title) continue;

        const sortOrder = monthOrderCounters.get(startMonth) ?? 0;
        monthOrderCounters.set(startMonth, sortOrder + 1);

        items.push({
          startMonth,
          endMonth,
          sortOrder,
          dateLabel,
          title,
          type,
          customColor,
        });
      }
    }

    return {
      sortOrder: pIndex,
      title: block.title,
      color: block.color,
      asOfDate: block.asOfDate,
      verticalAlign: block.verticalAlign,
      items,
    };
  });

  const notes: string[] = [];
  for (let rowIdx = lastProjectEndRow + 1; rowIdx <= maxRow; rowIdx++) {
    const row = ws.getRow(rowIdx);
    const text = extractCellText(row.getCell(1)).trim();
    if (text) {
      notes.push(text);
    }
  }
  if (notes.length === 0 && footerNoteCandidates.length > 0) {
    for (const rowIdx of footerNoteCandidates) {
      if (rowIdx > lastProjectEndRow) {
        const text = extractCellText(ws.getRow(rowIdx).getCell(1)).trim();
        if (text) notes.push(text);
      }
    }
  }

  return {
    board: {
      title: boardTitle,
      leftHeader,
      rightHeader,
      months,
      notes,
      titleBox: { ...DEFAULT_TITLE_BOX },
    },
    projects,
  };
}

export async function buildTimelineExcel(
  data: BoardResponse,
  options?: { paper?: 'a3' | 'a4' }
): Promise<Buffer> {
  const paper = options?.paper === 'a4' ? 'a4' : 'a3';
  const paperSize = (paper === 'a4' ? 9 : 8) as ExcelJS.PaperSize; // 8 = A3, 9 = A4

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Timeline Dashboard';
  workbook.created = new Date();

  const ws = workbook.addWorksheet('Timeline70', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  // Configure A3/A4 Landscape, Fit to 1 Page Wide x 1 Page Tall
  ws.pageSetup = {
    paperSize,
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 1,
    horizontalCentered: true,
    margins: {
      left: 0.2,
      right: 0.2,
      top: 0.25,
      bottom: 0.25,
      header: 0.15,
      footer: 0.15,
    },
  };

  if (data.board.title.trim()) {
    ws.headerFooter = {
      oddHeader: `&C&B&14${data.board.title.trim()}`,
    };
  }

  const monthLabels =
    data.board.months.length > 0 ? data.board.months : DEFAULT_MONTHS;
  const monthCount = Math.max(1, monthLabels.length);
  const totalCols = monthCount + 1;

  const fontName = getBoardFontOption(data.board.fontFamily).excelName;
  const fontScaleRatio = normalizeBoardFontScale(data.board.fontScale) / 100;
  const scaledFontSize = (basePt: number): number =>
    Math.max(8, Math.min(22, Math.round(basePt * fontScaleRatio)));

  const projectFontScaleRatio =
    normalizeBoardFontScale(data.board.projectFontScale) / 100;
  const scaledProjectFontSize = (basePt: number): number =>
    Math.max(8, Math.min(22, Math.round(basePt * projectFontScaleRatio)));

  const leftColWidthPct = normalizeLeftColWidth(data.board.leftColWidth);
  const excelColAWidth = Math.max(
    20,
    Math.min(68, Math.round(34 * (leftColWidthPct / 15)))
  );

  // Dynamic columns (Project column + monthCount uniform months)
  ws.columns = [
    { width: excelColAWidth }, // A: Project
    ...Array.from({ length: monthCount }, () => ({ width: 18 })),
  ];

  // Row 1: Header (totalCols columns)
  const headerValues = [
    data.board.leftHeader || 'Timeline',
    ...monthLabels,
  ];
  const headerRow = ws.getRow(1);
  headerRow.height = 24;
  headerValues.forEach((label, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = label;
    cell.font = {
      name: fontName,
      size: idx === 0 ? scaledProjectFontSize(14) : scaledFontSize(14),
      bold: true,
      color: { argb: 'FF0F172A' },
    };
    cell.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      wrapText: true,
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF1F5F9' },
    };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF334155' } },
      bottom: { style: 'medium', color: { argb: 'FF334155' } },
      left: { style: 'thin', color: { argb: 'FF94A3B8' } },
      right: { style: 'thin', color: { argb: 'FF94A3B8' } },
    };
  });

  let currentRow = 2;

  for (const project of data.projects) {
    const spanningItems = project.items
      .filter((item) => item.endMonth > item.startMonth)
      .sort((a, b) => a.startMonth - b.startMonth || a.sortOrder - b.sortOrder);

    const singleByMonth = new Map<number, typeof project.items>();
    for (let m = 1; m <= monthCount; m++) {
      singleByMonth.set(m, []);
    }
    for (const item of project.items) {
      if (item.startMonth < 1 || item.startMonth > monthCount) continue;
      if (item.endMonth === item.startMonth) {
        singleByMonth.get(item.startMonth)?.push(item);
      }
    }
    for (const list of singleByMonth.values()) {
      list.sort((a, b) => a.sortOrder - b.sortOrder);
    }

    const spanningLanes: (typeof project.items)[] = [];
    for (const item of spanningItems) {
      let placed = false;
      for (const lane of spanningLanes) {
        const overlaps = lane.some(
          (other) =>
            !(item.endMonth < other.startMonth || item.startMonth > other.endMonth)
        );
        if (!overlaps) {
          lane.push(item);
          placed = true;
          break;
        }
      }
      if (!placed) {
        spanningLanes.push([item]);
      }
    }

    const maxSingleStack = Math.max(
      0,
      ...Array.from(singleByMonth.values()).map((l) => l.length)
    );
    const totalRows = Math.max(1, spanningLanes.length + maxSingleStack);
    const blockStartRow = currentRow;
    const blockEndRow = currentRow + totalRows - 1;
    const projectFillArgb = hexToArgb(project.color || '#93C5FD');
    const projectTextArgb = isDarkHex(project.color || '#93C5FD')
      ? 'FFFFFFFF'
      : 'FF000000';

    // Pre-fill every cell in the project block (columns 1..totalCols) with project background color
    for (let r = blockStartRow; r <= blockEndRow; r++) {
      const row = ws.getRow(r);
      row.height = 34;
      for (let c = 1; c <= totalCols; c++) {
        const cell = row.getCell(c);
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: projectFillArgb },
        };
        cell.border = {
          top:
            r === blockStartRow
              ? { style: 'medium', color: { argb: 'FF475569' } }
              : { style: 'hair', color: { argb: 'FFCBD5E1' } },
          bottom:
            r === blockEndRow
              ? { style: 'medium', color: { argb: 'FF475569' } }
              : { style: 'hair', color: { argb: 'FFCBD5E1' } },
          left: { style: 'thin', color: { argb: 'FF94A3B8' } },
          right: { style: 'thin', color: { argb: 'FF94A3B8' } },
        };
      }
    }

    // Column A: Project title (merged across block)
    if (blockEndRow > blockStartRow) {
      ws.mergeCells(blockStartRow, 1, blockEndRow, 1);
    }
    const cellA = ws.getRow(blockStartRow).getCell(1);
    cellA.value = project.title;
    cellA.font = {
      name: fontName,
      size: scaledProjectFontSize(14),
      bold: true,
      color: { argb: projectTextArgb },
    };
    cellA.alignment = {
      horizontal: 'left',
      vertical: project.verticalAlign ?? 'middle',
      wrapText: true,
    };

    const writeCardCell = (
      rowIdx: number,
      startCol: number,
      endCol: number,
      item: (typeof project.items)[number]
    ) => {
      if (endCol > startCol) {
        ws.mergeCells(rowIdx, startCol, rowIdx, endCol);
      }
      const cell = ws.getRow(rowIdx).getCell(startCol);
      const richParts: ExcelJS.RichText[] = [];
      if (item.dateLabel.trim()) {
        richParts.push({
          font: {
            name: fontName,
            size: scaledFontSize(13),
            bold: true,
            color: { argb: 'FF0F172A' },
          },
          text: item.title.trim() ? `${item.dateLabel}\n` : item.dateLabel,
        });
      }
      if (item.title.trim()) {
        richParts.push({
          font: {
            name: fontName,
            size: scaledFontSize(12),
            bold: false,
            color: { argb: 'FF1E293B' },
          },
          text: item.title,
        });
      }
      cell.value = richParts.length > 0 ? { richText: richParts } : '';

      const style = ITEM_TYPE_STYLES[item.type] ?? ITEM_TYPE_STYLES.normal;
      const bgHex = item.customColor || style.bg;
      const borderHex = style.border;
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: hexToArgb(bgHex) },
      };
      cell.alignment = {
        horizontal: item.textAlign ?? (endCol > startCol ? 'center' : 'left'),
        vertical: 'middle',
        wrapText: true,
      };
      const isSpanning = item.endMonth > item.startMonth || endCol > startCol;
      if (isSpanning) {
        const thickColor =
          item.type === 'meeting' ? 'FF9A3412' : 'FF1E293B';
        const thickEdge: Partial<ExcelJS.Border> = {
          style: 'medium',
          color: { argb: thickColor },
        };
        cell.border = {
          top: thickEdge,
          bottom: thickEdge,
          left: thickEdge,
          right: thickEdge,
        };
      } else {
        cell.border = {
          top: { style: 'thin', color: { argb: hexToArgb(borderHex) } },
          bottom: { style: 'thin', color: { argb: hexToArgb(borderHex) } },
          left: { style: 'thin', color: { argb: hexToArgb(borderHex) } },
          right: { style: 'thin', color: { argb: hexToArgb(borderHex) } },
        };
      }

      const lineCount =
        (item.dateLabel ? item.dateLabel.split('\n').length : 0) +
        (item.title ? item.title.split('\n').length : 0);
      const estimatedHeight = Math.max(30, lineCount * 15 + 8);
      const targetRow = ws.getRow(rowIdx);
      if (!targetRow.height || targetRow.height < estimatedHeight) {
        targetRow.height = estimatedHeight;
      }
    };

    spanningLanes.forEach((lane, laneIdx) => {
      const rowIdx = blockStartRow + laneIdx;
      for (const item of lane) {
        if (item.startMonth < 1 || item.startMonth > monthCount) continue;
        const clampedEnd = Math.min(monthCount, item.endMonth);
        writeCardCell(rowIdx, item.startMonth + 1, clampedEnd + 1, item);
      }
    });

    const singleStartRow = blockStartRow + spanningLanes.length;
    for (let m = 1; m <= monthCount; m++) {
      const monthItems = singleByMonth.get(m) ?? [];
      monthItems.forEach((item, idx) => {
        writeCardCell(singleStartRow + idx, m + 1, m + 1, item);
      });
    }

    currentRow = blockEndRow + 1;
  }

  // Blank separator row + footer notes merged across totalCols
  if (data.board.notes.length > 0) {
    currentRow += 1;
    for (const note of data.board.notes) {
      const noteRow = ws.getRow(currentRow);
      noteRow.height = 19;
      ws.mergeCells(currentRow, 1, currentRow, totalCols);
      const cell = noteRow.getCell(1);
      cell.value = note;
      cell.font = {
        name: fontName,
        size: scaledFontSize(12),
        italic: true,
        color: { argb: 'FF334155' },
      };
      cell.alignment = {
        horizontal: 'left',
        vertical: 'middle',
        wrapText: true,
      };
      cell.border = {};
      currentRow += 1;
    }
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
