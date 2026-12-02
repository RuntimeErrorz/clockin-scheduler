<template>
  <div class="container">
    <div class="calendar-wrapper">
      <div class="calendar-toolbar">
        <q-btn no-caps color="red" label="< 上月" @click="calendar?.prev()" />
        <q-btn no-caps label="今天" @click="calendar?.moveToToday()" />
        <q-btn
          no-caps
          color="primary"
          label="下月 >"
          @click="calendar?.next()"
        />
      </div>

      <q-calendar-month
        ref="calendar"
        v-model="selectedDate"
        :selected-dates="[selectedDate]"
        locale="zh-CN"
        @click-day="onSelectDay"
        @click-date="onSelectDay"
      >
        <template #day="{ scope: { timestamp } }">
          <div class="day-cell">
            <div
              v-if="dayOffMetaMap[timestamp.date]"
              class="dayoff-dot"
              :class="dayOffMetaMap[timestamp.date].dotClass"
            >
              <q-tooltip>
                {{ dayOffMetaMap[timestamp.date].tooltip }}
              </q-tooltip>
            </div>
            <div
              v-if="clockinHistory[timestamp.date]?.timein"
              class="record-time bg-red"
            >
              {{ clockinHistory[timestamp.date]?.timein }}
            </div>
            <div
              v-if="clockinHistory[timestamp.date]?.timeout"
              class="record-time bg-blue-8"
            >
              {{ clockinHistory[timestamp.date]?.timeout }}
            </div>
          </div>
        </template>
      </q-calendar-month>
    </div>

    <div class="input-wrapper">
      <div v-if="selectedRecordNote" class="selected-note">
        {{ selectedDate }} 休假备注：{{ selectedRecordNote }}
      </div>

      <div class="time-wrapper">
        <div class="time-picker">
          <div class="time-label text-red">上班时间</div>
          <q-time v-model="timein" color="red" format24h />
        </div>
        <div class="time-picker">
          <div class="time-label text-primary">下班时间</div>
          <q-time v-model="timeout" color="primary" format24h />
        </div>
      </div>

      <div class="button-wrapper">
        <q-btn color="red" label="清除时间" @click="clearTime" />
        <q-btn label="管理休假" @click="openDayOffDialog" />
        <q-btn color="primary" label="保存时间" @click="saveTime" />
      </div>
    </div>

    <div class="notify">{{ monthClockinInfo }}</div>
  </div>

  <q-dialog v-model="dayOffDialog">
    <q-card class="dayoff-card">
      <q-form @submit.prevent="addDayOff">
        <q-card-section class="text-center">
          <div class="text-h6">{{ selectedDate }}</div>
        </q-card-section>

        <q-card-section class="text-center q-pt-none">
          <q-option-group
            v-model="dayOffDay"
            inline
            :options="dayOffOptions"
            type="radio"
          />
          <q-input v-model="dayOffReason" label="备注" dense autofocus />
        </q-card-section>

        <q-card-actions align="around" class="text-primary">
          <q-btn color="red" flat label="清除休假" @click="clearDayOff" />
          <q-btn v-close-popup color="grey-7" flat label="取消" />
          <q-btn
            type="submit"
            flat
            label="确认"
            :disable="dayOffDay === null"
          />
        </q-card-actions>
      </q-form>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { useQuasar } from 'quasar';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import {
  calculateTimeDiffMinutes,
  clearDayOffRecord,
  clearTimeRecord,
  formatMonthSummary,
  getCurrentTime,
  getToday,
  isValidDayOff,
  loadClockinHistory,
  saveClockinHistory,
  upsertDayOffRecord,
  upsertTimeRecord,
  type ClockinHistory,
  type DayOffValue,
} from './utils/clockin';

interface CalendarRef {
  prev: () => void;
  next: () => void;
  moveToToday: () => void;
}

interface DayOffMeta {
  dotClass: string;
  tooltip: string;
}

const DAY_OFF_DOT_CLASSES: Record<DayOffValue, string> = {
  0: 'bg-grey',
  0.5: 'bg-red',
  1: 'bg-blue-8',
};

const dayOffOptions: Array<{
  label: string;
  value: DayOffValue;
  color: string;
}> = [
  { label: '0 天', value: 0, color: 'grey' },
  { label: '0.5 天', value: 0.5, color: 'red' },
  { label: '1 天', value: 1, color: 'blue' },
];

const $q = useQuasar();
const calendar = ref<CalendarRef | null>(null);
const now = ref(new Date());
const selectedDate = ref(getToday(now.value));
const timein = ref('');
const timeout = ref('');
const clockinHistory = ref<ClockinHistory>(loadClockinHistory());
const dayOffDialog = ref(false);
const dayOffReason = ref('');
const dayOffDay = ref<DayOffValue | null>(null);

const persistHistory = (nextHistory: ClockinHistory) => {
  clockinHistory.value = nextHistory;
  const saved = saveClockinHistory(nextHistory);
  if (!saved) {
    $q.notify({
      type: 'negative',
      message: '本地存储写入失败，请检查浏览器存储权限或可用空间',
    });
  }
  return saved;
};

const dayOffMetaMap = computed<Record<string, DayOffMeta>>(() => {
  const map: Record<string, DayOffMeta> = {};
  for (const [date, record] of Object.entries(clockinHistory.value)) {
    if (!isValidDayOff(record.dayOff)) {
      continue;
    }
    const reasonText = record.dayOffReason ? `：${record.dayOffReason}` : '';
    map[date] = {
      dotClass: DAY_OFF_DOT_CLASSES[record.dayOff],
      tooltip: `请假 ${record.dayOff} 天${reasonText}`,
    };
  }
  return map;
});

const selectedRecordNote = computed(
  () => clockinHistory.value[selectedDate.value]?.dayOffReason ?? ''
);

const initializeTime = () => {
  const record = clockinHistory.value[selectedDate.value];
  const nowHHMM = getCurrentTime();

  timein.value = record?.timein ? record.timein : nowHHMM;
  timeout.value = record?.timeout
    ? record.timeout
    : record?.timein
    ? nowHHMM
    : '';
};

const onSelectDay = (data: { scope: { timestamp: { date: string } } }) => {
  selectedDate.value = data.scope.timestamp.date;
};

const openDayOffDialog = () => {
  const record = clockinHistory.value[selectedDate.value];
  dayOffDay.value = isValidDayOff(record?.dayOff) ? record.dayOff : null;
  dayOffReason.value = record?.dayOffReason ?? '';
  dayOffDialog.value = true;
};

const addDayOff = () => {
  if (dayOffDay.value === null) {
    return;
  }

  const nextHistory = upsertDayOffRecord(
    clockinHistory.value,
    selectedDate.value,
    dayOffDay.value,
    dayOffReason.value
  );
  persistHistory(nextHistory);
  dayOffDialog.value = false;
};

const clearDayOff = () => {
  const nextHistory = clearDayOffRecord(
    clockinHistory.value,
    selectedDate.value
  );
  persistHistory(nextHistory);
  dayOffDialog.value = false;
};

const saveTime = () => {
  if (
    timein.value &&
    timeout.value &&
    calculateTimeDiffMinutes(timein.value, timeout.value) === null
  ) {
    $q.notify({
      type: 'warning',
      message: '下班时间不能早于上班时间',
    });
    return;
  }

  const nextHistory = upsertTimeRecord(
    clockinHistory.value,
    selectedDate.value,
    timein.value,
    timeout.value
  );
  if (persistHistory(nextHistory)) {
    $q.notify({
      type: 'positive',
      message: '已保存打卡时间',
      timeout: 1200,
    });
  }
};

const clearTime = () => {
  const nextHistory = clearTimeRecord(clockinHistory.value, selectedDate.value);
  persistHistory(nextHistory);
  initializeTime();
};

const monthClockinInfo = computed(() =>
  formatMonthSummary(clockinHistory.value, selectedDate.value, now.value)
);

watch(selectedDate, initializeTime, { immediate: true });

let clockTimer: ReturnType<typeof setInterval> | undefined;

const refreshNow = () => {
  now.value = new Date();
};

const onVisibilityChange = () => {
  if (document.visibilityState === 'visible') {
    refreshNow();
  }
};

onMounted(() => {
  clockTimer = setInterval(refreshNow, 60_000);
  document.addEventListener('visibilitychange', onVisibilityChange);
});

onUnmounted(() => {
  if (clockTimer !== undefined) {
    clearInterval(clockTimer);
  }
  document.removeEventListener('visibilitychange', onVisibilityChange);
});

defineOptions({
  name: 'App',
});
</script>

<style lang="scss" scoped>
.container {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  min-height: 100dvh;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 8px;
}

.calendar-toolbar {
  display: flex;
  justify-content: center;
  gap: 10px;
  margin: 6px 0 10px;
}

.day-cell {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-height: 36px;
}

.dayoff-dot {
  position: absolute;
  right: 2px;
  top: 2px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.record-time {
  display: flex;
  justify-content: center;
  font-size: 12px;
  color: #ffffff;
}

.input-wrapper {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  padding: 0 12px;
}

.selected-note {
  font-size: 14px;
  color: $grey-8;
  text-align: center;
}

.time-wrapper {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 16px 20px;
}

.time-picker {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.time-label {
  font-size: 13px;
  font-weight: 500;
}

.button-wrapper {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px 20px;
}

.notify {
  margin: 0 10px 6px;
  display: flex;
  justify-content: center;
  font-size: 20px;
  text-align: center;
}

.q-time {
  width: 192px;
  min-width: 192px;
  max-width: 192px;
}

.dayoff-card {
  width: min(350px, 90vw);
}
</style>
