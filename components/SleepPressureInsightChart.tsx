"use client";

import { useMemo, useState } from 'react';
import {
  CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { getChartRangeLabel, getChartRangeStart } from '@/lib/chartRange';
import { buildSleepPressureTimeline } from '@/lib/insights';
import type { SleepPressurePoint } from '@/lib/insights';
import { isNighttimeSleep, sleepIntervalMinutes } from '@/lib/sleepSummary';
import type { SleepEntry } from '@/lib/types';

interface SleepPressureInsightChartProps {
  entries: SleepEntry[] | null;
  rangeYears: number | 'all';
  loading: boolean;
}

function dateToString(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function createSampleEntries(today: Date): SleepEntry[] {
  const entries: SleepEntry[] = [];
  const patterns = [
    { bedtime: '22:30', wakeTime: '06:30', nap: null },
    { bedtime: '00:30', wakeTime: '06:30', nap: { start: '16:00', end: '17:00' } },
    { bedtime: '01:15', wakeTime: '07:00', nap: { start: '16:00', end: '19:00' } },
    { bedtime: '23:00', wakeTime: '06:45', nap: { start: '13:00', end: '13:20' } },
  ];

  for (let index = 0; index < 75; index++) {
    const wakeDate = new Date(today);
    wakeDate.setDate(wakeDate.getDate() - 74 + index);
    const pattern = patterns[Math.floor(index / 7) % patterns.length];
    entries.push({
      wake_date: dateToString(wakeDate),
      bedtime: pattern.bedtime,
      wake_time: pattern.wakeTime,
      sleep_duration_minutes: sleepIntervalMinutes(pattern.bedtime, pattern.wakeTime),
    });
    if (pattern.nap && index % 7 < 4) {
      const napDate = new Date(wakeDate);
      napDate.setDate(napDate.getDate() - 1);
      entries.push({
        wake_date: dateToString(napDate),
        bedtime: pattern.nap.start,
        wake_time: pattern.nap.end,
        sleep_duration_minutes: sleepIntervalMinutes(pattern.nap.start, pattern.nap.end),
      });
    }
  }
  return entries;
}

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  });
}

function SleepPressureTooltip({ active, payload, sample }: {
  active?: boolean;
  payload?: Array<{ payload: SleepPressurePoint }>;
  sample: boolean;
}) {
  const point = payload?.[0]?.payload;
  if (!active || !point || point.sleepHours === undefined) return null;
  const deviation = point.wakeDeviationMinutes;
  return (
    <div className="max-w-[300px] rounded-lg border border-gray-200 bg-white p-3 text-sm shadow-lg dark:border-gray-600 dark:bg-gray-800">
      {sample && <p className="text-xs font-semibold uppercase text-amber-700 dark:text-amber-300">Sample data</p>}
      <p className="mb-2 font-semibold text-gray-900 dark:text-white">Sleep ending {formatDate(point.timestamp)}</p>
      <p>Nighttime sleep: {point.sleepHours.toFixed(1)} h</p>
      <p>
        Wake-time deviation: {deviation === undefined ? 'Not enough prior nights'
          : deviation === 0 ? 'Same as median' : `${Math.abs(deviation)} min ${deviation < 0 ? 'earlier' : 'later'}`}
      </p>
      {point.pressure === undefined ? (
        <p>Pressure proxy unavailable: {point.unavailableReason}</p>
      ) : (
        <>
          <p>Pressure proxy at sleep start: {Math.round(point.pressure * 100)}%</p>
          <p>Estimated awake time: {point.awakeHours?.toFixed(1)} h</p>
          {point.naps.length === 0 ? (
            <p>No nap recorded</p>
          ) : point.naps.map((nap, index) => (
            <p key={`${nap.start}-${nap.end}-${index}`}>
              Nap: {nap.start}–{nap.end} ({nap.durationMinutes} min asleep)
            </p>
          ))}
        </>
      )}
    </div>
  );
}

export default function SleepPressureInsightChart({ entries, rangeYears, loading }: SleepPressureInsightChartProps) {
  const [view, setView] = useState<'auto' | 'sample' | 'actual'>('auto');
  const actualPoints = useMemo(() => entries ? buildSleepPressureTimeline(entries) : [], [entries]);
  const showSample = !loading && entries !== null && (view === 'sample' || (view === 'auto'
    && (!entries.some((entry) => !isNighttimeSleep(entry.bedtime, entry.wake_time))
      || !actualPoints.some((point) => point.pressure !== undefined))));
  const { points, startDate, endDate, deviationExtent, durationExtent } = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const endDate = dateToString(today);
    const allPoints = showSample ? buildSleepPressureTimeline(createSampleEntries(today)) : actualPoints;
    let startDate = rangeYears === 'all'
      ? allPoints.find((point) => point.wakeDate <= endDate)?.wakeDate ?? endDate
      : dateToString(getChartRangeStart(rangeYears, today));
    if (showSample) {
      const sampleStart = new Date(today);
      sampleStart.setDate(sampleStart.getDate() - 59);
      const sampleStartDate = dateToString(sampleStart);
      if (sampleStartDate > startDate) startDate = sampleStartDate;
    }
    const byDate = new Map(allPoints.map((point) => [point.wakeDate, point]));
    const points: Array<Partial<SleepPressurePoint> & { wakeDate: string; timestamp: number }> = [];
    const start = Date.parse(`${startDate}T00:00:00Z`);
    const end = Date.parse(`${endDate}T00:00:00Z`);
    for (let timestamp = start; timestamp <= end; timestamp += 86400000) {
      const wakeDate = new Date(timestamp).toISOString().slice(0, 10);
      points.push(byDate.get(wakeDate) ?? { wakeDate, timestamp: timestamp + 43200000 });
    }
    const maxDeviation = points.reduce((max, point) => Math.max(max, Math.abs(point.wakeDeviationMinutes ?? 0)), 0);
    return {
      points,
      startDate,
      endDate,
      deviationExtent: Math.max(30, Math.ceil(maxDeviation / 30) * 30),
      durationExtent: Math.max(12, Math.ceil(points.reduce((max, point) => Math.max(max, point.sleepHours ?? 0), 0))),
    };
  }, [actualPoints, rangeYears, showSample]);

  const sleepDays = points.filter((point) => point.sleepHours !== undefined).length;
  const modeledDays = points.filter((point) => point.pressure !== undefined).length;
  return (
    <section className="rounded-lg bg-white p-4 shadow-lg sm:p-8 dark:bg-gray-800">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Sleep pressure &amp; nighttime sleep</h2>
          <span className="text-xs font-medium text-gray-500 dark:text-gray-400">Experimental</span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {showSample && (
            <span className="text-xs font-semibold uppercase text-amber-700 dark:text-amber-300">Sample preview</span>
          )}
          <span className="text-sm text-gray-500 dark:text-gray-400">
            {showSample ? 'Recent sample · up to 60 days' : getChartRangeLabel(rangeYears)}
          </span>
          {!loading && entries !== null && (
            <button
              type="button"
              onClick={() => setView(showSample ? 'actual' : 'sample')}
              className="rounded-md border border-gray-300 px-3 py-1 text-sm text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700"
            >
              {showSample ? 'Show actual data' : 'Show sample'}
            </button>
          )}
        </div>
      </div>
      <p className="mb-4 text-sm text-gray-600 dark:text-gray-400">
        Nighttime sleep and wake-time deviation after each day’s modeled pressure. Darker shading indicates a lower
        proxy at sleep start. The model assumes pressure builds over 16 awake hours and a one-hour nap halves accumulated
        pressure. It is an illustration, not a measurement; unrecorded naps are not included.
        {showSample && ' Sample entries are fictional and are not saved.'}
      </p>
      <div className="mb-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-gray-600 dark:text-gray-300">
        <span className="inline-flex items-center gap-2"><span className="h-0.5 w-4 bg-cyan-600" />Nighttime sleep (hours)</span>
        <span className="inline-flex items-center gap-2"><span className="w-4 border-t-2 border-dashed border-violet-600" />Wake-time deviation (minutes)</span>
        <span className="inline-flex items-center gap-2"><span className="h-3 w-3 bg-amber-400/40" />Lower pressure proxy</span>
        <span>{modeledDays} modeled {modeledDays === 1 ? 'night' : 'nights'}</span>
      </div>
      {loading ? (
        <div className="flex h-[320px] items-center justify-center text-sm text-gray-500">Loading sleep data...</div>
      ) : entries === null ? (
        <div className="flex h-[320px] items-center justify-center text-sm text-gray-500">Sleep data is unavailable.</div>
      ) : sleepDays === 0 ? (
        <div className="flex h-[320px] items-center justify-center text-sm text-gray-500">No nighttime sleep entries in this date range.</div>
      ) : (
        <ResponsiveContainer width="100%" height={340}>
          <ComposedChart data={points} margin={{ top: 8, right: 12, bottom: 8, left: 8 }}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis
              type="number" dataKey="timestamp" scale="time"
              domain={[Date.parse(`${startDate}T00:00:00Z`), Date.parse(`${endDate}T00:00:00Z`) + 86400000]}
              tickFormatter={(value: number) => new Date(value).toLocaleDateString(undefined, {
                month: 'short', day: showSample ? 'numeric' : undefined,
                year: showSample ? undefined : '2-digit', timeZone: 'UTC',
              })}
              tick={{ fontSize: 11 }} tickCount={showSample ? 6 : undefined} minTickGap={32}
            />
            <YAxis yAxisId="sleep" domain={[0, durationExtent]} tickFormatter={(value: number) => `${value} h`} />
            <YAxis
              yAxisId="deviation" orientation="right" domain={[-deviationExtent, deviationExtent]}
              tickFormatter={(value: number) => `${value > 0 ? '+' : ''}${value}m`}
            />
            {points.map((point) => point.pressure === undefined ? null : (
              <ReferenceArea
                key={point.wakeDate} yAxisId="sleep" x1={point.timestamp - 43200000} x2={point.timestamp + 43200000}
                fill="#f59e0b" fillOpacity={0.06 + 0.3 * (1 - point.pressure)} strokeOpacity={0}
                ifOverflow="hidden"
              />
            ))}
            <ReferenceLine yAxisId="deviation" y={0} stroke="#94a3b8" strokeDasharray="4 4" />
            <Tooltip filterNull={false} content={<SleepPressureTooltip sample={showSample} />} />
            <Line
              yAxisId="sleep" type="linear" dataKey="sleepHours" stroke="#0891b2" strokeWidth={2}
              connectNulls={false} dot={{ r: 2.5 }} activeDot={{ r: 5 }} isAnimationActive={false}
            />
            <Line
              yAxisId="deviation" type="linear" dataKey="wakeDeviationMinutes" stroke="#7c3aed" strokeWidth={1.5}
              strokeDasharray="5 3" connectNulls={false} dot={{ r: 2 }} activeDot={{ r: 5 }} isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      )}
      <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
        Shading uses the previous wake-up through this night’s sleep start; wake-time deviation is for this night’s wake-up.
        No shading means the proxy could not be calculated, not that pressure was zero.
      </p>
    </section>
  );
}
