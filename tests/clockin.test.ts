import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CLOCKIN_STORAGE_KEY,
  calculateMonthStats,
  calculateTimeDiffMinutes,
  clearDayOffRecord,
  clearTimeRecord,
  extractMonth,
  formatMonthSummary,
  getRemainingWorkDaysInMonth,
  loadClockinHistory,
  sanitizeHistory,
  saveClockinHistory,
  upsertDayOffRecord,
  upsertTimeRecord,
  type ClockinHistory,
} from '../src/utils/clockin';

test('extractMonth extracts YYYY-MM without Date UTC parsing pitfalls', () => {
  assert.equal(extractMonth('2025-05-01'), '2025-05');
  assert.equal(extractMonth('2025-01-01'), '2025-01');
});

test('calculateTimeDiffMinutes handles valid, reversed, and invalid times', () => {
  assert.equal(calculateTimeDiffMinutes('09:00', '18:30'), 570);
  assert.equal(calculateTimeDiffMinutes('09:00', '09:00'), 0);
  assert.equal(calculateTimeDiffMinutes('22:00', '01:00'), null);
  assert.equal(calculateTimeDiffMinutes('25:00', '26:00'), null);
  assert.equal(calculateTimeDiffMinutes('invalid', '18:00'), null);
});

test('sanitizeHistory drops invalid/null/NaN values, removes empty records, and migrates dayoffReason', () => {
  const sanitized = sanitizeHistory({
    '2025-05-01': {
      timein: '09:00',
      timeout: '18:00',
      dayOff: 0.5,
      dayoffReason: '  看牙  ',
    },
    '2025-05-02': {
      dayOff: null,
      dayoffReason: '',
    },
    '2025-05-03': {
      dayOff: Number.NaN,
      timein: 'bad',
    },
    'not-a-date': {
      timein: '09:00',
    },
  });

  assert.deepEqual(sanitized, {
    '2025-05-01': {
      timein: '09:00',
      timeout: '18:00',
      dayOff: 0.5,
      dayOffReason: '看牙',
    },
  });
});

test('loadClockinHistory and saveClockinHistory handle corrupted and throwing storage safely', () => {
  const fakeStorage = {
    store: new Map<string, string>(),
    getItem(key: string) {
      return this.store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      this.store.set(key, value);
    },
  };

  fakeStorage.store.set(CLOCKIN_STORAGE_KEY, '{broken json');
  assert.deepEqual(loadClockinHistory(fakeStorage), {});

  fakeStorage.store.set(CLOCKIN_STORAGE_KEY, 'null');
  assert.deepEqual(loadClockinHistory(fakeStorage), {});

  const data: ClockinHistory = {
    '2025-05-05': { timein: '09:00', timeout: '19:00' },
  };
  assert.equal(saveClockinHistory(data, fakeStorage), true);
  assert.deepEqual(loadClockinHistory(fakeStorage), data);

  const throwingStorage = {
    getItem() {
      throw new Error('denied');
    },
    setItem() {
      throw new Error('quota exceeded');
    },
  };
  assert.deepEqual(loadClockinHistory(throwingStorage), {});
  assert.equal(saveClockinHistory(data, throwingStorage), false);
});

test('record mutations preserve sibling fields and delete empty zombie keys', () => {
  let history: ClockinHistory = {};

  history = upsertDayOffRecord(history, '2025-05-06', 0.5, '事假');
  history = upsertTimeRecord(history, '2025-05-06', '13:30', '18:00');
  assert.deepEqual(history['2025-05-06'], {
    dayOff: 0.5,
    dayOffReason: '事假',
    timein: '13:30',
    timeout: '18:00',
  });

  history = clearTimeRecord(history, '2025-05-06');
  assert.deepEqual(history['2025-05-06'], {
    dayOff: 0.5,
    dayOffReason: '事假',
  });

  history = clearDayOffRecord(history, '2025-05-06');
  assert.equal('2025-05-06' in history, false);
});

test('getRemainingWorkDaysInMonth excludes weekends, completed days, and scheduled leave', () => {
  // May 2025: 29=Thu, 30=Fri, 31=Sat
  const thuMorning = new Date(2025, 4, 29, 9, 0, 0);
  assert.equal(getRemainingWorkDaysInMonth({}, thuMorning), 2);

  // Today (Thu) completed -> only Fri remains
  assert.equal(
    getRemainingWorkDaysInMonth(
      { '2025-05-29': { timein: '09:00', timeout: '20:00' } },
      thuMorning
    ),
    1
  );

  // Today (Thu) has full day off, Fri has half day off -> 0.5 remaining workday
  assert.equal(
    getRemainingWorkDaysInMonth(
      {
        '2025-05-29': { dayOff: 1 },
        '2025-05-30': { dayOff: 0.5 },
      },
      thuMorning
    ),
    0.5
  );

  // Saturday (May 31, 2025) must NOT count today as a remaining workday
  const sat = new Date(2025, 4, 31, 10, 0, 0);
  assert.equal(getRemainingWorkDaysInMonth({}, sat), 0);
});

test('calculateMonthStats and formatMonthSummary avoid Infinity/NaN and handle all branches', () => {
  const history: ClockinHistory = {
    '2025-05-01': { timein: '09:00', timeout: '19:00' }, // 10h
    '2025-05-02': { dayOff: 1 }, // 8h
    '2025-05-03': { timein: '20:00', timeout: '09:00' }, // reversed -> ignored
    '2025-04-30': { timein: '09:00', timeout: '21:00' }, // different month -> ignored
  };

  const stats = calculateMonthStats(history, '2025-05');
  assert.equal(stats.clockinMinutes, 600);
  assert.equal(stats.monthDayOff, 1);
  assert.equal(stats.totalMinutes, 1080); // 18h

  // Remaining workdays === 0 with shortfall -> no Infinity or NaN
  const lastSaturday = new Date(2025, 4, 31, 12, 0, 0);
  const zeroDaysSummary = formatMonthSummary(
    history,
    '2025-05-31',
    lastSaturday
  );
  assert.equal(
    zeroDaysSummary,
    '2025-05：已请假 1 天，总打卡 18.00 小时，本月已无剩余工作日，还差 222.00 小时'
  );
  assert.equal(zeroDaysSummary.includes('Infinity'), false);
  assert.equal(zeroDaysSummary.includes('NaN'), false);

  // Target achieved (>= 240h) even when 0 remaining workdays
  const achievedHistory: ClockinHistory = {};
  for (let day = 1; day <= 24; day++) {
    const key = `2025-05-${String(day).padStart(2, '0')}`;
    achievedHistory[key] = { timein: '09:00', timeout: '19:00' }; // 24 * 10h = 240h
  }
  assert.equal(
    formatMonthSummary(achievedHistory, '2025-05-31', lastSaturday),
    '2025-05：已请假 0 天，总打卡 240.00 小时，本月目标已达成'
  );

  // Different month omits daily target hint
  assert.equal(
    formatMonthSummary(history, '2025-04-15', lastSaturday),
    '2025-04：已请假 0 天，总打卡 12.00 小时'
  );
});
