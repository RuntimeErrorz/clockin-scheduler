<template>
  <div class="container">
    <div class="calendar-wrapper">
      <div class="calendar-button">
        <q-btn no-caps color="red" @click="calendar?.prev()">
          &lt; Prev
        </q-btn>
        <q-btn no-caps @click="calendar?.moveToToday()"> Today </q-btn>
        <q-btn no-caps color="primary" @click="calendar?.next()">
          Next &gt;
        </q-btn>
      </div>
      <q-calendar-month
        ref="calendar"
        v-model="selectedDate"
        :now="selectedDate"
        @click-day="onSelectDay"
        @click-date="onSelectDay"
      >
        <template #day="{ scope: { timestamp } }">
          <div
            v-if="dayOffMetaMap[timestamp.date]"
            class="dot-dayoff"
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
        </template>
      </q-calendar-month>
    </div>
    <div class="input-wrapper">
      <div class="time-wrapper">
        <q-time v-model="timein" color="red" />
        <q-time v-model="timeout" />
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
    <q-card style="min-width: 350px">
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
  0: 'grey-dot',
  0.5: 'red-dot',
  1: 'blue-dot',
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
  persistHistory(nextHistory);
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
  height: 100vh;
  justify-content: space-between;
  .calendar-wrapper {
    .calendar-button {
      margin: 5px 0 10px 0;
      justify-content: center;
      display: flex;
      > *:not(:first-child) {
        margin-left: 10px;
      }
    }
    .dot-dayoff {
      position: absolute;
      right: 2px;
      top: -20px;
      width: 8px;
      height: 8px;
      border-radius: 50%;
    }
    .grey-dot {
      background-color: $grey;
    }
    .blue-dot {
      background-color: $blue-8;
    }
    .red-dot {
      background-color: $red;
    }
    .record-time {
      display: flex;
      justify-content: center;
      font-size: 12px;
      color: white;
    }
  }
  .input-wrapper {
    .time-wrapper {
      > *:not(:first-child) {
        margin-left: 20px;
      }
      display: flex;
      justify-content: center;
    }
    .button-wrapper {
      > *:not(:first-child) {
        margin-left: 20px;
      }
      margin-top: 20px;
      display: flex;
      justify-content: center;
      .q-btn {
        font-family: system-ui, -apple-system, 'PingFang SC',
          'Noto Sans CJK SC', 'Microsoft YaHei', sans-serif;
        line-height: 1;
      }
    }
  }
  .notify {
    margin: 0 10px 6px 10px;
    display: flex;
    justify-content: center;
    font-size: 22px;
    text-align: center;
  }
}
.q-time {
  min-width: 192px;
  max-width: 192px;
}
.q-dialog__inner.flex > .q-card {
  margin-bottom: 20vh;
}
</style>
