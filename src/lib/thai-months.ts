export const MIN_BOARD_MONTHS = 1;
export const MAX_BOARD_MONTHS = 24;

export const THAI_MONTH_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
] as const;

export const THAI_MONTH_FULL = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
] as const;

export function countMonthRange(
  startMonth: number,
  startYearBE: number,
  endMonth: number,
  endYearBE: number
): number {
  return (endYearBE - startYearBE) * 12 + (endMonth - startMonth) + 1;
}

export function generateThaiMonthLabels(
  startMonth: number,
  startYearBE: number,
  endMonth: number,
  endYearBE: number
): string[] {
  if (
    !Number.isInteger(startMonth) ||
    !Number.isInteger(endMonth) ||
    !Number.isInteger(startYearBE) ||
    !Number.isInteger(endYearBE) ||
    startMonth < 1 ||
    startMonth > 12 ||
    endMonth < 1 ||
    endMonth > 12
  ) {
    return [];
  }

  const count = countMonthRange(startMonth, startYearBE, endMonth, endYearBE);
  if (count < MIN_BOARD_MONTHS || count > MAX_BOARD_MONTHS) {
    return [];
  }

  const labels: string[] = [];
  let m = startMonth;
  let y = startYearBE;
  for (let i = 0; i < count; i++) {
    const shortYear = String(y).slice(-2);
    labels.push(`${THAI_MONTH_SHORT[m - 1]}${shortYear}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return labels;
}
