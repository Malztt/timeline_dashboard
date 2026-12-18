import type {
  BoardFontId,
  ItemType,
  TextAlign,
  TitleBoxConfig,
  VerticalAlign,
} from '@/types/timeline';
import {
  BOARD_FONT_OPTIONS,
  isValidBoardFontId,
  MAX_BOARD_FONT_SCALE,
  MAX_LEFT_COL_WIDTH,
  MIN_BOARD_FONT_SCALE,
  MIN_LEFT_COL_WIDTH,
} from '@/lib/fonts';
import { MAX_BOARD_MONTHS, MIN_BOARD_MONTHS } from '@/lib/thai-months';

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; details?: string };

export const VALID_ITEM_TYPES: readonly ItemType[] = [
  'normal',
  'range',
  'meeting',
] as const;

export const VALID_VERTICAL_ALIGNS: readonly VerticalAlign[] = [
  'top',
  'middle',
  'bottom',
] as const;

const VALID_ALIGNS = ['left', 'center', 'right'] as const;
const MIN_ITEM_FONT_SCALE = 60;
const MAX_ITEM_FONT_SCALE = 200;

export function isValidTextAlign(value: unknown): value is TextAlign {
  return (
    typeof value === 'string' &&
    (VALID_ALIGNS as readonly string[]).includes(value)
  );
}

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value);
}

export function normalizeHexColor(hex: string): string {
  return hex.toUpperCase();
}

export function isValidItemType(value: unknown): value is ItemType {
  return (
    typeof value === 'string' &&
    (VALID_ITEM_TYPES as readonly string[]).includes(value)
  );
}

export function isValidVerticalAlign(value: unknown): value is VerticalAlign {
  return (
    typeof value === 'string' &&
    (VALID_VERTICAL_ALIGNS as readonly string[]).includes(value)
  );
}

export function isValidMonth(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_BOARD_MONTHS &&
    value <= MAX_BOARD_MONTHS
  );
}

function validateMonthLabelsArray(value: unknown): ValidationResult<string[]> {
  if (
    !Array.isArray(value) ||
    value.length < MIN_BOARD_MONTHS ||
    value.length > MAX_BOARD_MONTHS ||
    !value.every((m) => typeof m === 'string' && m.trim().length > 0)
  ) {
    return {
      ok: false,
      error: 'Invalid months',
      details: `months must be an array of ${MIN_BOARD_MONTHS} to ${MAX_BOARD_MONTHS} non-empty strings.`,
    };
  }
  return {
    ok: true,
    data: value.map((m) => (m as string).trim()),
  };
}

export function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isFiniteNumberInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

export type TitleBoxPatch = Partial<TitleBoxConfig>;

export function validateTitleBoxPatch(
  value: unknown
): ValidationResult<TitleBoxPatch> {
  if (!isPlainObject(value)) {
    return {
      ok: false,
      error: 'Invalid titleBox',
      details: 'titleBox must be an object.',
    };
  }

  const out: TitleBoxPatch = {};

  if (value.x !== undefined) {
    if (!isFiniteNumberInRange(value.x, 0, 95)) {
      return {
        ok: false,
        error: 'Invalid titleBox.x',
        details: 'titleBox.x must be a finite number between 0 and 95.',
      };
    }
    out.x = value.x;
  }

  if (value.y !== undefined) {
    if (!isFiniteNumberInRange(value.y, 0, 95)) {
      return {
        ok: false,
        error: 'Invalid titleBox.y',
        details: 'titleBox.y must be a finite number between 0 and 95.',
      };
    }
    out.y = value.y;
  }

  if (value.width !== undefined) {
    if (!isFiniteNumberInRange(value.width, 15, 100)) {
      return {
        ok: false,
        error: 'Invalid titleBox.width',
        details: 'titleBox.width must be a finite number between 15 and 100.',
      };
    }
    out.width = value.width;
  }

  if (value.fontSize !== undefined) {
    if (!isFiniteNumberInRange(value.fontSize, 11, 32)) {
      return {
        ok: false,
        error: 'Invalid titleBox.fontSize',
        details: 'titleBox.fontSize must be a finite number between 11 and 32.',
      };
    }
    out.fontSize = value.fontSize;
  }

  if (value.bgColor !== undefined) {
    if (!isValidHexColor(value.bgColor)) {
      return {
        ok: false,
        error: 'Invalid titleBox.bgColor',
        details: 'titleBox.bgColor must be a valid #RRGGBB hex string.',
      };
    }
    out.bgColor = normalizeHexColor(value.bgColor);
  }

  if (value.textColor !== undefined) {
    if (!isValidHexColor(value.textColor)) {
      return {
        ok: false,
        error: 'Invalid titleBox.textColor',
        details: 'titleBox.textColor must be a valid #RRGGBB hex string.',
      };
    }
    out.textColor = normalizeHexColor(value.textColor);
  }

  if (value.align !== undefined) {
    if (
      typeof value.align !== 'string' ||
      !(VALID_ALIGNS as readonly string[]).includes(value.align)
    ) {
      return {
        ok: false,
        error: 'Invalid titleBox.align',
        details: `titleBox.align must be one of: ${VALID_ALIGNS.join(', ')}.`,
      };
    }
    out.align = value.align as TitleBoxConfig['align'];
  }

  return { ok: true, data: out };
}

export interface UpdateBoardInput {
  tabName?: string;
  title?: string;
  leftHeader?: string;
  rightHeader?: string;
  months?: string[];
  notes?: string[];
  titleBox?: TitleBoxPatch;
  pageBreaks?: string[];
  fontFamily?: BoardFontId;
  fontScale?: number;
  projectFontScale?: number;
  headerFontScale?: number;
  leftColWidth?: number;
}

export function validateUpdateBoard(body: unknown): ValidationResult<UpdateBoardInput> {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Invalid request body', details: 'Expected a JSON object.' };
  }

  const out: UpdateBoardInput = {};

  if (body.tabName !== undefined) {
    if (typeof body.tabName !== 'string' || body.tabName.trim().length === 0) {
      return { ok: false, error: 'Invalid tabName', details: 'tabName must be a non-empty string.' };
    }
    out.tabName = body.tabName.trim().slice(0, 80);
  }

  if (body.title !== undefined) {
    if (typeof body.title !== 'string') {
      return { ok: false, error: 'Invalid title', details: 'title must be a string.' };
    }
    out.title = body.title;
  }

  if (body.leftHeader !== undefined) {
    if (typeof body.leftHeader !== 'string') {
      return { ok: false, error: 'Invalid leftHeader', details: 'leftHeader must be a string.' };
    }
    out.leftHeader = body.leftHeader;
  }

  if (body.rightHeader !== undefined) {
    if (typeof body.rightHeader !== 'string') {
      return { ok: false, error: 'Invalid rightHeader', details: 'rightHeader must be a string.' };
    }
    out.rightHeader = body.rightHeader;
  }

  if (body.months !== undefined) {
    const validatedMonths = validateMonthLabelsArray(body.months);
    if (!validatedMonths.ok) return validatedMonths;
    out.months = validatedMonths.data;
  }

  if (body.notes !== undefined) {
    if (!Array.isArray(body.notes) || !body.notes.every((n) => typeof n === 'string')) {
      return {
        ok: false,
        error: 'Invalid notes',
        details: 'notes must be an array of strings.',
      };
    }
    out.notes = body.notes;
  }

  if (body.titleBox !== undefined) {
    const tb = validateTitleBoxPatch(body.titleBox);
    if (!tb.ok) return tb;
    out.titleBox = tb.data;
  }

  if (body.pageBreaks !== undefined) {
    if (
      !Array.isArray(body.pageBreaks) ||
      !body.pageBreaks.every((id) => typeof id === 'string' && id.trim().length > 0)
    ) {
      return {
        ok: false,
        error: 'Invalid pageBreaks',
        details: 'pageBreaks must be an array of non-empty project ID strings.',
      };
    }
    const seen = new Set<string>();
    const deduped: string[] = [];
    for (const rawId of body.pageBreaks) {
      const trimmed = rawId.trim();
      if (!seen.has(trimmed)) {
        seen.add(trimmed);
        deduped.push(trimmed);
      }
    }
    out.pageBreaks = deduped;
  }

  if (body.fontFamily !== undefined) {
    if (!isValidBoardFontId(body.fontFamily)) {
      return {
        ok: false,
        error: 'Invalid fontFamily',
        details: `fontFamily must be one of: ${BOARD_FONT_OPTIONS.map((o) => o.id).join(', ')}.`,
      };
    }
    out.fontFamily = body.fontFamily;
  }

  if (body.fontScale !== undefined) {
    if (!isFiniteNumberInRange(body.fontScale, MIN_BOARD_FONT_SCALE, MAX_BOARD_FONT_SCALE)) {
      return {
        ok: false,
        error: 'Invalid fontScale',
        details: `fontScale must be a finite number between ${MIN_BOARD_FONT_SCALE} and ${MAX_BOARD_FONT_SCALE}.`,
      };
    }
    out.fontScale = Math.round(body.fontScale);
  }

  if (body.projectFontScale !== undefined) {
    if (
      !isFiniteNumberInRange(
        body.projectFontScale,
        MIN_BOARD_FONT_SCALE,
        MAX_BOARD_FONT_SCALE
      )
    ) {
      return {
        ok: false,
        error: 'Invalid projectFontScale',
        details: `projectFontScale must be a finite number between ${MIN_BOARD_FONT_SCALE} and ${MAX_BOARD_FONT_SCALE}.`,
      };
    }
    out.projectFontScale = Math.round(body.projectFontScale);
  }

  if (body.headerFontScale !== undefined) {
    if (
      !isFiniteNumberInRange(
        body.headerFontScale,
        MIN_BOARD_FONT_SCALE,
        MAX_BOARD_FONT_SCALE
      )
    ) {
      return {
        ok: false,
        error: 'Invalid headerFontScale',
        details: `headerFontScale must be a finite number between ${MIN_BOARD_FONT_SCALE} and ${MAX_BOARD_FONT_SCALE}.`,
      };
    }
    out.headerFontScale = Math.round(body.headerFontScale);
  }

  if (body.leftColWidth !== undefined) {
    if (!isFiniteNumberInRange(body.leftColWidth, MIN_LEFT_COL_WIDTH, MAX_LEFT_COL_WIDTH)) {
      return {
        ok: false,
        error: 'Invalid leftColWidth',
        details: `leftColWidth must be a finite number between ${MIN_LEFT_COL_WIDTH} and ${MAX_LEFT_COL_WIDTH}.`,
      };
    }
    out.leftColWidth = Math.round(body.leftColWidth * 10) / 10;
  }

  return { ok: true, data: out };
}

export interface CreateProjectInput {
  title: string;
  color: string;
  asOfDate: string;
  verticalAlign: VerticalAlign;
  textAlign?: TextAlign;
  fontScale?: number | null;
  sortOrder?: number;
}

export function validateCreateProject(body: unknown): ValidationResult<CreateProjectInput> {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Invalid request body', details: 'Expected a JSON object.' };
  }

  if (typeof body.title !== 'string' || body.title.trim().length === 0) {
    return {
      ok: false,
      error: 'Invalid title',
      details: 'title must be a non-empty string.',
    };
  }

  let color = '#93C5FD';
  if (body.color !== undefined) {
    if (!isValidHexColor(body.color)) {
      return {
        ok: false,
        error: 'Invalid color',
        details: 'color must be a valid #RRGGBB hex string.',
      };
    }
    color = normalizeHexColor(body.color);
  }

  let asOfDate = '';
  if (body.asOfDate !== undefined) {
    if (typeof body.asOfDate !== 'string') {
      return {
        ok: false,
        error: 'Invalid asOfDate',
        details: 'asOfDate must be a string.',
      };
    }
    asOfDate = body.asOfDate;
  }

  let verticalAlign: VerticalAlign = 'middle';
  if (body.verticalAlign !== undefined) {
    if (!isValidVerticalAlign(body.verticalAlign)) {
      return {
        ok: false,
        error: 'Invalid verticalAlign',
        details: `verticalAlign must be one of: ${VALID_VERTICAL_ALIGNS.join(', ')}.`,
      };
    }
    verticalAlign = body.verticalAlign;
  }

  let textAlign: TextAlign = 'left';
  if (body.textAlign !== undefined) {
    if (!isValidTextAlign(body.textAlign)) {
      return {
        ok: false,
        error: 'Invalid textAlign',
        details: `textAlign must be one of: ${VALID_ALIGNS.join(', ')}.`,
      };
    }
    textAlign = body.textAlign;
  }

  let fontScale: number | null = null;
  if (body.fontScale !== undefined && body.fontScale !== null) {
    if (
      !isFiniteNumberInRange(
        body.fontScale,
        MIN_ITEM_FONT_SCALE,
        MAX_ITEM_FONT_SCALE
      )
    ) {
      return {
        ok: false,
        error: 'Invalid fontScale',
        details: `fontScale must be null or a finite number between ${MIN_ITEM_FONT_SCALE} and ${MAX_ITEM_FONT_SCALE}.`,
      };
    }
    const rounded = Math.round(body.fontScale);
    fontScale = rounded === 100 ? null : rounded;
  }

  let sortOrder: number | undefined;
  if (body.sortOrder !== undefined) {
    if (!isNonNegativeInt(body.sortOrder)) {
      return {
        ok: false,
        error: 'Invalid sortOrder',
        details: 'sortOrder must be a non-negative integer.',
      };
    }
    sortOrder = body.sortOrder;
  }

  return {
    ok: true,
    data: {
      title: body.title,
      color,
      asOfDate,
      verticalAlign,
      textAlign,
      fontScale,
      sortOrder,
    },
  };
}

export interface UpdateProjectInput {
  title?: string;
  color?: string;
  asOfDate?: string;
  verticalAlign?: VerticalAlign;
  textAlign?: TextAlign;
  fontScale?: number | null;
}

export function validateUpdateProject(body: unknown): ValidationResult<UpdateProjectInput> {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Invalid request body', details: 'Expected a JSON object.' };
  }

  const out: UpdateProjectInput = {};

  if (body.title !== undefined) {
    if (typeof body.title !== 'string' || body.title.trim().length === 0) {
      return {
        ok: false,
        error: 'Invalid title',
        details: 'title must be a non-empty string.',
      };
    }
    out.title = body.title;
  }

  if (body.color !== undefined) {
    if (!isValidHexColor(body.color)) {
      return {
        ok: false,
        error: 'Invalid color',
        details: 'color must be a valid #RRGGBB hex string.',
      };
    }
    out.color = normalizeHexColor(body.color);
  }

  if (body.asOfDate !== undefined) {
    if (typeof body.asOfDate !== 'string') {
      return {
        ok: false,
        error: 'Invalid asOfDate',
        details: 'asOfDate must be a string.',
      };
    }
    out.asOfDate = body.asOfDate;
  }

  if (body.verticalAlign !== undefined) {
    if (!isValidVerticalAlign(body.verticalAlign)) {
      return {
        ok: false,
        error: 'Invalid verticalAlign',
        details: `verticalAlign must be one of: ${VALID_VERTICAL_ALIGNS.join(', ')}.`,
      };
    }
    out.verticalAlign = body.verticalAlign;
  }

  if (body.textAlign !== undefined) {
    if (!isValidTextAlign(body.textAlign)) {
      return {
        ok: false,
        error: 'Invalid textAlign',
        details: `textAlign must be one of: ${VALID_ALIGNS.join(', ')}.`,
      };
    }
    out.textAlign = body.textAlign;
  }

  if (body.fontScale !== undefined) {
    if (body.fontScale === null) {
      out.fontScale = null;
    } else if (
      !isFiniteNumberInRange(
        body.fontScale,
        MIN_ITEM_FONT_SCALE,
        MAX_ITEM_FONT_SCALE
      )
    ) {
      return {
        ok: false,
        error: 'Invalid fontScale',
        details: `fontScale must be null or a finite number between ${MIN_ITEM_FONT_SCALE} and ${MAX_ITEM_FONT_SCALE}.`,
      };
    } else {
      const rounded = Math.round(body.fontScale);
      out.fontScale = rounded === 100 ? null : rounded;
    }
  }

  return { ok: true, data: out };
}

export interface BulkAlignInput {
  verticalAlign: VerticalAlign;
}

export function validateBulkAlign(body: unknown): ValidationResult<BulkAlignInput> {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Invalid request body', details: 'Expected a JSON object.' };
  }

  if (!isValidVerticalAlign(body.verticalAlign)) {
    return {
      ok: false,
      error: 'Invalid verticalAlign',
      details: `verticalAlign must be one of: ${VALID_VERTICAL_ALIGNS.join(', ')}.`,
    };
  }

  return { ok: true, data: { verticalAlign: body.verticalAlign } };
}

export interface ReorderProjectsInput {
  orderedIds: string[];
}

export function validateReorderProjects(body: unknown): ValidationResult<ReorderProjectsInput> {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Invalid request body', details: 'Expected a JSON object.' };
  }

  if (
    !Array.isArray(body.orderedIds) ||
    body.orderedIds.length === 0 ||
    !body.orderedIds.every((id) => typeof id === 'string' && id.trim().length > 0)
  ) {
    return {
      ok: false,
      error: 'Invalid orderedIds',
      details: 'orderedIds must be a non-empty array of project ID strings.',
    };
  }

  return { ok: true, data: { orderedIds: body.orderedIds } };
}

export interface CreateItemInput {
  projectId: string;
  startMonth: number;
  endMonth: number;
  sortOrder?: number;
  dateLabel: string;
  title: string;
  type: ItemType;
  customColor: string | null;
  borderColor?: string | null;
  borderWidth?: number | null;
  textAlign?: TextAlign;
  fontScale?: number | null;
}

export function validateCreateItem(body: unknown): ValidationResult<CreateItemInput> {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Invalid request body', details: 'Expected a JSON object.' };
  }

  if (typeof body.projectId !== 'string' || body.projectId.trim().length === 0) {
    return {
      ok: false,
      error: 'Invalid projectId',
      details: 'projectId must be a non-empty string.',
    };
  }

  if (!isValidMonth(body.startMonth)) {
    return {
      ok: false,
      error: 'Invalid startMonth',
      details: 'startMonth must be an integer between 1 and 24.',
    };
  }

  const endMonth = body.endMonth === undefined ? body.startMonth : body.endMonth;
  if (!isValidMonth(endMonth)) {
    return {
      ok: false,
      error: 'Invalid endMonth',
      details: 'endMonth must be an integer between 1 and 24.',
    };
  }

  if (endMonth < body.startMonth) {
    return {
      ok: false,
      error: 'Invalid month range',
      details: 'endMonth must be greater than or equal to startMonth.',
    };
  }

  const dateLabel = body.dateLabel === undefined ? '' : body.dateLabel;
  const title = body.title === undefined ? '' : body.title;

  if (typeof dateLabel !== 'string') {
    return { ok: false, error: 'Invalid dateLabel', details: 'dateLabel must be a string.' };
  }
  if (typeof title !== 'string') {
    return { ok: false, error: 'Invalid title', details: 'title must be a string.' };
  }
  if (dateLabel.trim().length === 0 && title.trim().length === 0) {
    return {
      ok: false,
      error: 'Empty item content',
      details: 'At least one of dateLabel or title must be non-empty.',
    };
  }

  let type: ItemType = endMonth > body.startMonth ? 'range' : 'normal';
  if (body.type !== undefined) {
    if (!isValidItemType(body.type)) {
      return {
        ok: false,
        error: 'Invalid type',
        details: `type must be one of: ${VALID_ITEM_TYPES.join(', ')}.`,
      };
    }
    type = body.type;
  }

  let customColor: string | null = null;
  if (body.customColor !== undefined && body.customColor !== null && body.customColor !== '') {
    if (!isValidHexColor(body.customColor)) {
      return {
        ok: false,
        error: 'Invalid customColor',
        details: 'customColor must be a valid #RRGGBB hex string or null.',
      };
    }
    customColor = normalizeHexColor(body.customColor);
  }

  let sortOrder: number | undefined;
  if (body.sortOrder !== undefined) {
    if (!isNonNegativeInt(body.sortOrder)) {
      return {
        ok: false,
        error: 'Invalid sortOrder',
        details: 'sortOrder must be a non-negative integer.',
      };
    }
    sortOrder = body.sortOrder;
  }

  let textAlign: TextAlign = 'left';
  if (body.textAlign !== undefined) {
    if (
      typeof body.textAlign !== 'string' ||
      !(VALID_ALIGNS as readonly string[]).includes(body.textAlign)
    ) {
      return {
        ok: false,
        error: 'Invalid textAlign',
        details: `textAlign must be one of: ${VALID_ALIGNS.join(', ')}.`,
      };
    }
    textAlign = body.textAlign as TextAlign;
  }

  let borderColor: string | null = null;
  if (body.borderColor !== undefined && body.borderColor !== null) {
    if (typeof body.borderColor !== 'string' || !isValidHexColor(body.borderColor)) {
      return {
        ok: false,
        error: 'Invalid borderColor',
        details: 'borderColor must be a valid #RRGGBB hex string or null.',
      };
    }
    borderColor = normalizeHexColor(body.borderColor);
  }

  let borderWidth: number | null = null;
  if (body.borderWidth !== undefined && body.borderWidth !== null) {
    if (!isFiniteNumberInRange(body.borderWidth, 0, 3)) {
      return {
        ok: false,
        error: 'Invalid borderWidth',
        details: 'borderWidth must be a finite number between 0 and 3, or null.',
      };
    }
    const rounded = Math.round(body.borderWidth);
    borderWidth = rounded === 1 ? null : rounded;
  }

  let fontScale: number | null = null;
  if (body.fontScale !== undefined && body.fontScale !== null) {
    if (!isFiniteNumberInRange(body.fontScale, 60, 200)) {
      return {
        ok: false,
        error: 'Invalid fontScale',
        details: 'fontScale must be a finite number between 60 and 200, or null.',
      };
    }
    const rounded = Math.round(body.fontScale);
    fontScale = rounded === 100 ? null : rounded;
  }

  return {
    ok: true,
    data: {
      projectId: body.projectId,
      startMonth: body.startMonth,
      endMonth,
      sortOrder,
      dateLabel,
      title,
      type,
      customColor,
      borderColor,
      borderWidth,
      textAlign,
      fontScale,
    },
  };
}

export interface UpdateItemInput {
  projectId?: string;
  startMonth?: number;
  endMonth?: number;
  sortOrder?: number;
  dateLabel?: string;
  title?: string;
  type?: ItemType;
  customColor?: string | null;
  borderColor?: string | null;
  borderWidth?: number | null;
  textAlign?: TextAlign;
  fontScale?: number | null;
}

export function validateUpdateItem(body: unknown): ValidationResult<UpdateItemInput> {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Invalid request body', details: 'Expected a JSON object.' };
  }

  const out: UpdateItemInput = {};

  if (body.projectId !== undefined) {
    if (typeof body.projectId !== 'string' || body.projectId.trim().length === 0) {
      return {
        ok: false,
        error: 'Invalid projectId',
        details: 'projectId must be a non-empty string.',
      };
    }
    out.projectId = body.projectId;
  }

  if (body.startMonth !== undefined) {
    if (!isValidMonth(body.startMonth)) {
      return {
        ok: false,
        error: 'Invalid startMonth',
        details: 'startMonth must be an integer between 1 and 24.',
      };
    }
    out.startMonth = body.startMonth;
  }

  if (body.endMonth !== undefined) {
    if (!isValidMonth(body.endMonth)) {
      return {
        ok: false,
        error: 'Invalid endMonth',
        details: 'endMonth must be an integer between 1 and 24.',
      };
    }
    out.endMonth = body.endMonth;
  }

  if (out.startMonth !== undefined && out.endMonth !== undefined && out.endMonth < out.startMonth) {
    return {
      ok: false,
      error: 'Invalid month range',
      details: 'endMonth must be greater than or equal to startMonth.',
    };
  }

  if (body.sortOrder !== undefined) {
    if (!isNonNegativeInt(body.sortOrder)) {
      return {
        ok: false,
        error: 'Invalid sortOrder',
        details: 'sortOrder must be a non-negative integer.',
      };
    }
    out.sortOrder = body.sortOrder;
  }

  if (body.dateLabel !== undefined) {
    if (typeof body.dateLabel !== 'string') {
      return { ok: false, error: 'Invalid dateLabel', details: 'dateLabel must be a string.' };
    }
    out.dateLabel = body.dateLabel;
  }

  if (body.title !== undefined) {
    if (typeof body.title !== 'string') {
      return { ok: false, error: 'Invalid title', details: 'title must be a string.' };
    }
    out.title = body.title;
  }

  if (body.type !== undefined) {
    if (!isValidItemType(body.type)) {
      return {
        ok: false,
        error: 'Invalid type',
        details: `type must be one of: ${VALID_ITEM_TYPES.join(', ')}.`,
      };
    }
    out.type = body.type;
  }

  if (body.customColor !== undefined) {
    if (body.customColor === null || body.customColor === '') {
      out.customColor = null;
    } else if (isValidHexColor(body.customColor)) {
      out.customColor = normalizeHexColor(body.customColor);
    } else {
      return {
        ok: false,
        error: 'Invalid customColor',
        details: 'customColor must be a valid #RRGGBB hex string or null.',
      };
    }
  }

  if (body.textAlign !== undefined) {
    if (
      typeof body.textAlign !== 'string' ||
      !(VALID_ALIGNS as readonly string[]).includes(body.textAlign)
    ) {
      return {
        ok: false,
        error: 'Invalid textAlign',
        details: `textAlign must be one of: ${VALID_ALIGNS.join(', ')}.`,
      };
    }
    out.textAlign = body.textAlign as TextAlign;
  }

  if (body.borderColor !== undefined) {
    if (body.borderColor === null) {
      out.borderColor = null;
    } else if (typeof body.borderColor === 'string' && isValidHexColor(body.borderColor)) {
      out.borderColor = normalizeHexColor(body.borderColor);
    } else {
      return {
        ok: false,
        error: 'Invalid borderColor',
        details: 'borderColor must be a valid #RRGGBB hex string or null.',
      };
    }
  }

  if (body.borderWidth !== undefined) {
    if (body.borderWidth === null) {
      out.borderWidth = null;
    } else if (isFiniteNumberInRange(body.borderWidth, 0, 3)) {
      const rounded = Math.round(body.borderWidth);
      out.borderWidth = rounded === 1 ? null : rounded;
    } else {
      return {
        ok: false,
        error: 'Invalid borderWidth',
        details: 'borderWidth must be a finite number between 0 and 3, or null.',
      };
    }
  }

  if (body.fontScale !== undefined) {
    if (body.fontScale === null) {
      out.fontScale = null;
    } else if (isFiniteNumberInRange(body.fontScale, 60, 200)) {
      const rounded = Math.round(body.fontScale);
      out.fontScale = rounded === 100 ? null : rounded;
    } else {
      return {
        ok: false,
        error: 'Invalid fontScale',
        details: 'fontScale must be a finite number between 60 and 200, or null.',
      };
    }
  }

  return { ok: true, data: out };
}

export interface MoveItemInput {
  itemId: string;
  targetProjectId: string;
  targetStartMonth: number;
  targetEndMonth?: number;
  targetIndex?: number;
}

export function validateMoveItem(body: unknown): ValidationResult<MoveItemInput> {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Invalid request body', details: 'Expected a JSON object.' };
  }

  if (typeof body.itemId !== 'string' || body.itemId.trim().length === 0) {
    return { ok: false, error: 'Invalid itemId', details: 'itemId must be a non-empty string.' };
  }

  if (typeof body.targetProjectId !== 'string' || body.targetProjectId.trim().length === 0) {
    return {
      ok: false,
      error: 'Invalid targetProjectId',
      details: 'targetProjectId must be a non-empty string.',
    };
  }

  if (!isValidMonth(body.targetStartMonth)) {
    return {
      ok: false,
      error: 'Invalid targetStartMonth',
      details: 'targetStartMonth must be an integer between 1 and 24.',
    };
  }

  let targetEndMonth: number | undefined;
  if (body.targetEndMonth !== undefined) {
    if (!isValidMonth(body.targetEndMonth)) {
      return {
        ok: false,
        error: 'Invalid targetEndMonth',
        details: 'targetEndMonth must be an integer between 1 and 24.',
      };
    }
    if (body.targetEndMonth < body.targetStartMonth) {
      return {
        ok: false,
        error: 'Invalid month range',
        details: 'targetEndMonth must be greater than or equal to targetStartMonth.',
      };
    }
    targetEndMonth = body.targetEndMonth;
  }

  let targetIndex: number | undefined;
  if (body.targetIndex !== undefined) {
    if (!isNonNegativeInt(body.targetIndex)) {
      return {
        ok: false,
        error: 'Invalid targetIndex',
        details: 'targetIndex must be a non-negative integer.',
      };
    }
    targetIndex = body.targetIndex;
  }

  return {
    ok: true,
    data: {
      itemId: body.itemId,
      targetProjectId: body.targetProjectId,
      targetStartMonth: body.targetStartMonth,
      targetEndMonth,
      targetIndex,
    },
  };
}

export interface ValidatedCreateBoardInput {
  mode: 'blank' | 'copy' | 'seed';
  name?: string;
  sourceBoardId?: string;
  months?: string[];
}

export function validateCreateBoard(
  body: unknown
): ValidationResult<ValidatedCreateBoardInput> {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Invalid request body', details: 'Expected a JSON object.' };
  }

  const rawMode = body.mode === undefined ? 'blank' : body.mode;
  if (rawMode !== 'blank' && rawMode !== 'copy' && rawMode !== 'seed') {
    return {
      ok: false,
      error: 'Invalid mode',
      details: 'mode must be one of: blank, copy, seed.',
    };
  }

  let name: string | undefined;
  if (body.name !== undefined) {
    if (typeof body.name !== 'string') {
      return { ok: false, error: 'Invalid name', details: 'name must be a string.' };
    }
    const trimmed = body.name.trim();
    if (trimmed.length > 0) {
      name = trimmed.slice(0, 80);
    }
  }

  let sourceBoardId: string | undefined;
  if (body.sourceBoardId !== undefined) {
    if (typeof body.sourceBoardId !== 'string' || body.sourceBoardId.trim().length === 0) {
      return {
        ok: false,
        error: 'Invalid sourceBoardId',
        details: 'sourceBoardId must be a non-empty string.',
      };
    }
    sourceBoardId = body.sourceBoardId.trim();
  }

  if (rawMode === 'copy' && !sourceBoardId) {
    return {
      ok: false,
      error: 'Missing sourceBoardId',
      details: 'sourceBoardId is required when mode is "copy".',
    };
  }

  let months: string[] | undefined;
  if (body.months !== undefined) {
    const validatedMonths = validateMonthLabelsArray(body.months);
    if (!validatedMonths.ok) return validatedMonths;
    months = validatedMonths.data;
  }

  return {
    ok: true,
    data: { mode: rawMode, name, sourceBoardId, months },
  };
}

export function validateRenameBoard(
  body: unknown
): ValidationResult<{ tabName: string }> {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Invalid request body', details: 'Expected a JSON object.' };
  }
  if (typeof body.tabName !== 'string' || body.tabName.trim().length === 0) {
    return {
      ok: false,
      error: 'Invalid tabName',
      details: 'tabName must be a non-empty string.',
    };
  }
  return { ok: true, data: { tabName: body.tabName.trim().slice(0, 80) } };
}
