import type { SleepEntry } from '@/lib/types';

export interface SleepTargetBand {
  minimumHours: number;
  maximumHours: number;
}

export interface DailySleepSummary {
  wakeDate: string;
  sleepHours: number;
  entryCount: number;
}

export interface WakeTimeDeviation {
  wakeDate: string;
  wakeMinutes: number;
  referenceMinutes?: number;
  deviationMinutes?: number;
  priorReadings: number;
}

function minutesSinceMidnight(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function sleepIntervalMinutes(bedtime: string, wakeTime: string): number {
  return (minutesSinceMidnight(wakeTime) - minutesSinceMidnight(bedtime) + 1440) % 1440 || 1440;
}

export function isNighttimeSleep(bedtime: string, wakeTime: string): boolean {
  const start = minutesSinceMidnight(bedtime);
  const end = start + sleepIntervalMinutes(bedtime, wakeTime);
  let nighttimeMinutes = 0;
  for (let nightStart = -120; nightStart < end; nightStart += 1440) {
    nighttimeMinutes += Math.max(0, Math.min(end, nightStart + 720) - Math.max(start, nightStart));
  }
  return nighttimeMinutes > (end - start) / 2;
}

export function getSleepTargetBand(age?: number): SleepTargetBand | null {
  if (age !== undefined && age < 18) return null;
  if (age !== undefined && age >= 65) return { minimumHours: 7, maximumHours: 8 };
  return { minimumHours: 7, maximumHours: 9 };
}

export function aggregateDailySleep(entries: SleepEntry[]): DailySleepSummary[] {
  const days = new Map<string, { totalMinutes: number; entryCount: number }>();

  entries.forEach((entry) => {
    if (!isNighttimeSleep(entry.bedtime, entry.wake_time)) return;
    const wakeDate = entry.wake_date.slice(0, 10);
    const day = days.get(wakeDate) ?? { totalMinutes: 0, entryCount: 0 };
    day.totalMinutes += entry.sleep_duration_minutes;
    day.entryCount++;
    days.set(wakeDate, day);
  });

  return Array.from(days.entries())
    .sort(([firstDate], [secondDate]) => firstDate.localeCompare(secondDate))
    .map(([wakeDate, day]) => ({
      wakeDate,
      sleepHours: Number((day.totalMinutes / 60).toFixed(2)),
      entryCount: day.entryCount,
    }));
}

function medianClockTime(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  let largestGap = -1;
  let startIndex = 0;
  sorted.forEach((value, index) => {
    const next = index + 1 < sorted.length ? sorted[index + 1] : sorted[0] + 1440;
    if (next - value > largestGap) {
      largestGap = next - value;
      startIndex = (index + 1) % sorted.length;
    }
  });
  const unwrapped = sorted.slice(startIndex).concat(sorted.slice(0, startIndex).map((value) => value + 1440));
  const middle = Math.floor(unwrapped.length / 2);
  const median = unwrapped.length % 2
    ? unwrapped[middle]
    : (unwrapped[middle - 1] + unwrapped[middle]) / 2;
  return Math.round(median) % 1440;
}

export function getWakeTimeDeviations(entries: SleepEntry[]): WakeTimeDeviation[] {
  const wakeByDate = new Map<string, number>();
  entries.forEach((entry) => {
    if (!isNighttimeSleep(entry.bedtime, entry.wake_time)) return;
    const date = entry.wake_date.slice(0, 10);
    const wake = minutesSinceMidnight(entry.wake_time);
    wakeByDate.set(date, Math.max(wakeByDate.get(date) ?? wake, wake));
  });

  const days = Array.from(wakeByDate, ([wakeDate, wakeMinutes]) => ({
    wakeDate,
    wakeMinutes,
    dayNumber: Date.parse(`${wakeDate}T00:00:00Z`) / 86400000,
  })).sort((a, b) => a.dayNumber - b.dayNumber);

  let first = 0;
  return days.map((day, index) => {
    while (first < index && day.dayNumber - days[first].dayNumber > 14) first++;
    const previous = days.slice(first, index);
    if (previous.length < 4) {
      return { wakeDate: day.wakeDate, wakeMinutes: day.wakeMinutes, priorReadings: previous.length };
    }
    const referenceMinutes = medianClockTime(previous.map((other) => other.wakeMinutes));
    const deviationMinutes = ((day.wakeMinutes - referenceMinutes + 2160) % 1440) - 720;
    return {
      wakeDate: day.wakeDate,
      wakeMinutes: day.wakeMinutes,
      referenceMinutes,
      deviationMinutes,
      priorReadings: previous.length,
    };
  });
}