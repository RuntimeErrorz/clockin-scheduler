export const CLOCKIN_STORAGE_KEY = 'clockinHistory';
export const MONTHLY_TARGET_HOURS = 240;
export const MONTHLY_TARGET_MINUTES = MONTHLY_TARGET_HOURS * 60;
export const DAY_OFF_HOURS = 8;
export const DAY_OFF_MINUTES = DAY_OFF_HOURS * 60;

export type DayOffValue = 0 | 0.5 | 1;

export interface ClockinRecord {
  timein?: string;
  timeout?: string;
  dayOff?: DayOffValue;
  dayOffReason?: string;
}

export type ClockinHistory = Record<string, ClockinRecord>;

export interface MonthStats {
  clockinMinutes: number;
  monthDayOff: number;
  totalMinutes: number;
}

const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidDateKey(value: string): boolean {
  return DATE_KEY_REGEX.test(value);
}

export function isValidTimeString(value: unknown): value is string {
  return typeof value === 'string' && TIME_REGEX.test(value);
}

export function isValidDayOff(value: unknown): value is DayOffValue {
  return value === 0 || value === 0.5 || value === 1;
}

export function formatDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatMonth(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function extractMonth(dateStr: string): string {
  return dateStr.slice(0, 7);
}

export function getToday(now = new Date()): string {
  return formatDate(now);
}

export function getCurrentTime(now = new Date()): string {
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function parseTimeToMinutes(time: string): number | null {
  const match = TIME_REGEX.exec(time);
  if (!match) {
    return null;
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

export function calculateTimeDiffMinutes(
  timein: string,
  timeout: string
): number | null {
  const inMinutes = parseTimeToMinutes(timein);
  const outMinutes = parseTimeToMinutes(timeout);
  if (inMinutes === null || outMinutes === null || outMinutes < inMinutes) {
    return null;
  }
  return outMinutes - inMinutes;
}

export function isWorkDay(date: Date): boolean {
  const day = date.getDay();
  return day !== 0 && day !== 6;
}

function isRecordEmpty(record: ClockinRecord): boolean {
  return (
    record.timein === undefined &&
    record.timeout === undefined &&
    record.dayOff === undefined &&
    record.dayOffReason === undefined
  );
}

function normalizeRecord(raw: unknown): ClockinRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const candidate = raw as Record<string, unknown>;
  const record: ClockinRecord = {};

  if (isValidTimeString(candidate.timein)) {
    record.timein = candidate.timein;
  }
  if (isValidTimeString(candidate.timeout)) {
    record.timeout = candidate.timeout;
  }
  if (isValidDayOff(candidate.dayOff)) {
    record.dayOff = candidate.dayOff;
  }

  // Migrate legacy lowercase `dayoffReason` field if present
  const rawReason =
    typeof candidate.dayOffReason === 'string'
      ? candidate.dayOffReason
      : typeof candidate.dayoffReason === 'string'
      ? candidate.dayoffReason
      : '';
  const trimmedReason = rawReason.trim();
  if (trimmedReason) {
    record.dayOffReason = trimmedReason;
  }

  return isRecordEmpty(record) ? null : record;
}

export function sanitizeHistory(raw: unknown): ClockinHistory {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }

  const sanitized: ClockinHistory = {};
  for (const [date, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!isValidDateKey(date)) {
      continue;
    }
    const normalized = normalizeRecord(value);
    if (normalized) {
      sanitized[date] = normalized;
    }
  }
  return sanitized;
}

export function loadClockinHistory(
  storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage !==
  'undefined'
    ? localStorage
    : undefined
): ClockinHistory {
  if (!storage) {
    return {};
  }

  try {
    const raw = storage.getItem(CLOCKIN_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    return sanitizeHistory(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function saveClockinHistory(
  history: ClockinHistory,
  storage: Pick<Storage, 'setItem'> | undefined = typeof localStorage !==
  'undefined'
    ? localStorage
    : undefined
): boolean {
  if (!storage) {
    return false;
  }

  try {
    storage.setItem(CLOCKIN_STORAGE_KEY, JSON.stringify(history));
    return true;
  } catch {
    return false;
  }
}

export function upsertTimeRecord(
  history: ClockinHistory,
  date: string,
  timein: string,
  timeout: string
): ClockinHistory {
  const existing = history[date] ?? {};
  const nextRecord: ClockinRecord = { ...existing };

  if (isValidTimeString(timein)) {
    nextRecord.timein = timein;
  } else {
    delete nextRecord.timein;
  }

  if (isValidTimeString(timeout)) {
    nextRecord.timeout = timeout;
  } else {
    delete nextRecord.timeout;
  }

  const nextHistory: ClockinHistory = { ...history };
  if (isRecordEmpty(nextRecord)) {
    delete nextHistory[date];
  } else {
    nextHistory[date] = nextRecord;
  }
  return nextHistory;
}

export function clearTimeRecord(
  history: ClockinHistory,
  date: string
): ClockinHistory {
  const existing = history[date];
  if (!existing) {
    return history;
  }

  const nextRecord: ClockinRecord = { ...existing };
  delete nextRecord.timein;
  delete nextRecord.timeout;

  const nextHistory: ClockinHistory = { ...history };
  if (isRecordEmpty(nextRecord)) {
    delete nextHistory[date];
  } else {
    nextHistory[date] = nextRecord;
  }
  return nextHistory;
}

export function upsertDayOffRecord(
  history: ClockinHistory,
  date: string,
  dayOff: DayOffValue,
  reason: string
): ClockinHistory {
  const existing = history[date] ?? {};
  const nextRecord: ClockinRecord = {
    ...existing,
    dayOff,
  };

  const trimmedReason = reason.trim();
  if (trimmedReason) {
    nextRecord.dayOffReason = trimmedReason;
  } else {
    delete nextRecord.dayOffReason;
  }

  return {
    ...history,
    [date]: nextRecord,
  };
}

export function clearDayOffRecord(
  history: ClockinHistory,
  date: string
): ClockinHistory {
  const existing = history[date];
  if (!existing) {
    return history;
  }

  const nextRecord: ClockinRecord = { ...existing };
  delete nextRecord.dayOff;
  delete nextRecord.dayOffReason;

  const nextHistory: ClockinHistory = { ...history };
  if (isRecordEmpty(nextRecord)) {
    delete nextHistory[date];
  } else {
    nextHistory[date] = nextRecord;
  }
  return nextHistory;
}

export function getRemainingWorkDaysInMonth(
  history: ClockinHistory,
  now = new Date()
): number {
  const year = now.getFullYear();
  const month = now.getMonth();
  const lastDayOfMonth = new Date(year, month + 1, 0).getDate();
  let remainingWorkDays = 0;

  for (let day = now.getDate(); day <= lastDayOfMonth; day++) {
    const date = new Date(year, month, day);
    if (!isWorkDay(date)) {
      continue;
    }

    const record = history[formatDate(date)];
    const isCompleted = Boolean(record?.timein && record?.timeout);
    if (isCompleted) {
      continue;
    }

    const dayOff = record?.dayOff ?? 0;
    remainingWorkDays += Math.max(0, 1 - dayOff);
  }

  return remainingWorkDays;
}

export function calculateMonthStats(
  history: ClockinHistory,
  monthStr: string
): MonthStats {
  let clockinMinutes = 0;
  let monthDayOff = 0;

  for (const [date, record] of Object.entries(history)) {
    if (!date.startsWith(monthStr)) {
      continue;
    }

    if (record.timein && record.timeout) {
      const diff = calculateTimeDiffMinutes(record.timein, record.timeout);
      if (diff !== null) {
        clockinMinutes += diff;
      }
    }

    if (isValidDayOff(record.dayOff)) {
      monthDayOff += record.dayOff;
    }
  }

  return {
    clockinMinutes,
    monthDayOff,
    totalMinutes: clockinMinutes + monthDayOff * DAY_OFF_MINUTES,
  };
}

export function formatMonthSummary(
  history: ClockinHistory,
  selectedDate: string,
  now = new Date()
): string {
  const selectedMonth = extractMonth(selectedDate);
  const { monthDayOff, totalMinutes } = calculateMonthStats(
    history,
    selectedMonth
  );

  const baseInfo = `${selectedMonth}：已请假 ${monthDayOff} 天，总打卡 ${(
    totalMinutes / 60
  ).toFixed(2)} 小时`;

  if (formatMonth(now) !== selectedMonth) {
    return baseInfo;
  }

  const remainingMinutes = MONTHLY_TARGET_MINUTES - totalMinutes;
  if (remainingMinutes <= 0) {
    return `${baseInfo}，本月目标已达成`;
  }

  const remainingWorkDays = getRemainingWorkDaysInMonth(history, now);
  if (remainingWorkDays <= 0) {
    return `${baseInfo}，本月已无剩余工作日，还差 ${(
      remainingMinutes / 60
    ).toFixed(2)} 小时`;
  }

  const dailyRequiredHours = remainingMinutes / 60 / remainingWorkDays;
  return `${baseInfo}，接下来的 ${remainingWorkDays} 个工作日每天需打卡 ${dailyRequiredHours.toFixed(
    2
  )} 小时`;
}
