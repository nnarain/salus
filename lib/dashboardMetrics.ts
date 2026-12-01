import type { BiometricEntry, NutritionEntry, UserProfile } from '@/lib/types';
import { normalizeWeightToKilograms, poundsToKilograms } from '@/lib/weight';
import { aggregateDailyNutrition } from '@/lib/nutritionSummary';
import { getVisceralFatScaleRatio } from '@/lib/healthRisk';

export interface SevenDayCalorieSummary {
  averageIntakeKcal?: number;
  daysLogged: number;
  windowDays: 7;
}

export interface ThirtyDayWeightTrend {
  currentAverageKg?: number;
  previousAverageKg?: number;
  differenceKg?: number;
  currentDaysLogged: number;
  previousDaysLogged: number;
  isSample?: boolean;
}

export type SummaryTone = 'green' | 'blue' | 'yellow' | 'red';

export const CALORIE_BALANCE_TOLERANCE_KCAL = 100;

export function calculateFatFreeMassIndex(
  weight: BiometricEntry | undefined,
  bodyFat: BiometricEntry | undefined,
  profile: UserProfile | null,
): number | undefined {
  if (!weight || !bodyFat || !profile || !Number.isFinite(weight.value) || weight.value <= 0
    || !Number.isFinite(bodyFat.value) || bodyFat.value <= 0 || bodyFat.value >= 100
    || bodyFat.unit !== '%' || !Number.isFinite(profile.height) || !profile.height || profile.height <= 0) {
    return undefined;
  }
  const weightKg = normalizeWeightToKilograms(weight.value, weight.unit);
  const heightFactor = profile.height_unit
    ? { cm: 0.01, inches: 0.0254, feet: 0.3048 }[profile.height_unit]
    : undefined;
  if (weightKg === null || heightFactor === undefined) return undefined;
  const heightMetres = profile.height * heightFactor;
  const ffmi = weightKg * (1 - bodyFat.value / 100) / (heightMetres * heightMetres);
  return Number.isFinite(ffmi) ? ffmi : undefined;
}

export function getFatFreeMassIndexReference(
  ffmi: number | undefined,
  profile: UserProfile | null,
): 'below' | 'at-or-above' | 'unavailable' {
  if (ffmi === undefined || !Number.isFinite(ffmi) || !profile
    || !Number.isFinite(profile.age) || profile.age! < 18
    || (profile.biological_sex !== 'male' && profile.biological_sex !== 'female')) {
    return 'unavailable';
  }
  const cutoff = profile.biological_sex === 'male' ? 17 : 15;
  return ffmi < cutoff ? 'below' : 'at-or-above';
}

export function getVisceralFatScaleColor(ratio: number): string {
  return `hsl(${120 * (1 - ratio)}, 75%, 45%)`;
}

export interface VisceralFatChartPoint {
  date: string;
  value: number;
  scale_min?: number | null;
  scale_max?: number | null;
  ratio: number | null;
}

export function getVisceralFatChartData(entries: BiometricEntry[]): VisceralFatChartPoint[] {
  return entries
    .filter((entry) => entry.metric_type === 'visceral_fat_level')
    .sort((first, second) => first.date.localeCompare(second.date)
      || (first.created_at ?? '').localeCompare(second.created_at ?? ''))
    .map((entry) => ({
      date: entry.date,
      value: entry.value,
      scale_min: entry.scale_min,
      scale_max: entry.scale_max,
      ratio: getVisceralFatScaleRatio(entry),
    }));
}

function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function dateOffset(date: Date, days: number): string {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return dateKey(result);
}

function utcToday(today: Date): Date {
  return new Date(`${dateKey(today)}T00:00:00Z`);
}

export function getSevenDayLowestWeight(entries: BiometricEntry[], today = new Date()): number | undefined {
  const endDate = dateKey(utcToday(today));
  const startDate = dateOffset(utcToday(today), -6);
  const weights = entries.flatMap((entry) => {
    if (entry.metric_type !== 'weight' || entry.date < startDate || entry.date > endDate
      || !Number.isFinite(entry.value) || entry.value <= 0) return [];
    const weightKg = normalizeWeightToKilograms(entry.value, entry.unit);
    return weightKg === null ? [] : [weightKg];
  });
  return weights.length > 0 ? Math.min(...weights) : undefined;
}

export function getCalorieBalanceTone(estimatedBalanceKcal: number | null): SummaryTone {
  if (estimatedBalanceKcal === null) return 'blue';
  if (estimatedBalanceKcal > CALORIE_BALANCE_TOLERANCE_KCAL && estimatedBalanceKcal <= 500) return 'green';
  if (estimatedBalanceKcal > 500) return 'yellow';
  if (estimatedBalanceKcal >= -CALORIE_BALANCE_TOLERANCE_KCAL) return 'blue';
  if (estimatedBalanceKcal >= -300) return 'yellow';
  return 'red';
}

export function getWeightTrendTone(weightChangeKg: number | undefined, normalizedRisk: number | null): SummaryTone {
  if (weightChangeKg === undefined || weightChangeKg === 0 || normalizedRisk === null) return 'blue';
  if (normalizedRisk < 0.33) return weightChangeKg > 0 ? 'green' : 'yellow';
  return weightChangeKg < 0 ? 'green' : 'red';
}

export function getSevenDayCalorieSummary(
  entries: NutritionEntry[],
  today = new Date(),
): SevenDayCalorieSummary {
  const endDate = dateKey(utcToday(today));
  const startDate = dateOffset(utcToday(today), -6);
  const dailyCalories = aggregateDailyNutrition(entries)
    .filter((entry) => entry.date >= startDate && entry.date <= endDate
      && entry.calories_kcal !== null && !entry.estimated && !entry.partial)
    .map((entry) => entry.calories_kcal!);

  const daysLogged = dailyCalories.length;
  const totalCalories = dailyCalories.reduce((sum, value) => sum + value, 0);
  return {
    averageIntakeKcal: daysLogged > 0 ? Math.round(totalCalories / daysLogged) : undefined,
    daysLogged,
    windowDays: 7,
  };
}

export function getThirtyDayWeightTrend(
  entries: BiometricEntry[],
  today = new Date(),
): ThirtyDayWeightTrend {
  const todayDate = utcToday(today);
  const endDate = dateKey(todayDate);
  const currentStart = dateOffset(todayDate, -29);
  const previousStart = dateOffset(todayDate, -59);
  const previousEnd = dateOffset(todayDate, -30);
  const dailyWeights = new Map<string, { totalKg: number; count: number }>();

  entries.forEach((entry) => {
    if (entry.metric_type !== 'weight' || entry.value <= 0) return;
    const date = entry.date.slice(0, 10);
    if (date < previousStart || date > endDate) return;
    const daily = dailyWeights.get(date) ?? { totalKg: 0, count: 0 };
    daily.totalKg += entry.unit === 'lbs' ? poundsToKilograms(entry.value) : entry.value;
    daily.count++;
    dailyWeights.set(date, daily);
  });

  const currentDays = Array.from(dailyWeights.entries())
    .filter(([date]) => date >= currentStart && date <= endDate)
    .map(([, daily]) => daily.totalKg / daily.count);
  const previousDays = Array.from(dailyWeights.entries())
    .filter(([date]) => date >= previousStart && date <= previousEnd)
    .map(([, daily]) => daily.totalKg / daily.count);
  const currentAverageKg = currentDays.length > 0
    ? currentDays.reduce((sum, value) => sum + value, 0) / currentDays.length
    : undefined;
  const previousAverageKg = previousDays.length > 0
    ? previousDays.reduce((sum, value) => sum + value, 0) / previousDays.length
    : undefined;
  const hasReliableComparison = currentDays.length >= 2 && previousDays.length >= 2;

  return {
    currentAverageKg: currentAverageKg === undefined ? undefined : Number(currentAverageKg.toFixed(2)),
    previousAverageKg: previousAverageKg === undefined ? undefined : Number(previousAverageKg.toFixed(2)),
    differenceKg: hasReliableComparison && currentAverageKg !== undefined && previousAverageKg !== undefined
      ? Number((currentAverageKg - previousAverageKg).toFixed(2))
      : undefined,
    currentDaysLogged: currentDays.length,
    previousDaysLogged: previousDays.length,
  };
}

export function createSampleThirtyDayWeightTrend(today = new Date()): ThirtyDayWeightTrend {
  const todayDate = utcToday(today);
  const readings = [
    { daysAgo: 58, kilograms: 84.4 },
    { daysAgo: 51, kilograms: 84.2 },
    { daysAgo: 44, kilograms: 84.1 },
    { daysAgo: 37, kilograms: 83.8 },
    { daysAgo: 29, kilograms: 83.3 },
    { daysAgo: 22, kilograms: 83.1 },
    { daysAgo: 15, kilograms: 82.8 },
    { daysAgo: 8, kilograms: 82.5 },
    { daysAgo: 1, kilograms: 82.3 },
  ];
  const entries = readings.map(({ daysAgo, kilograms }) => ({
    date: dateOffset(todayDate, -daysAgo),
    metric_type: 'weight',
    value: kilograms,
    unit: 'kg',
  }));

  return { ...getThirtyDayWeightTrend(entries, today), isSample: true };
}
