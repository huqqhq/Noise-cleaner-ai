import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import {
  Activity,
  AudioWaveform,
  CalendarDays,
  CalendarRange,
  Lock,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { UsageLogDoc } from '../types';
import { getIstDateKey } from '../utils/usageTracker';

function formatDateLabel(dateKey: string, todayKey: string, yesterdayKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const pretty = new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);

  if (dateKey === todayKey) return `Today · ${pretty}`;
  if (dateKey === yesterdayKey) return `Yesterday · ${pretty}`;
  return pretty;
}

function formatMonthLabel(monthKey: string, currentMonthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, 1));
  const pretty = new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
  return monthKey === currentMonthKey ? `${pretty} (This Month)` : pretty;
}

function formatTimestamp(ts: { toDate?: () => Date } | null): string {
  if (!ts?.toDate) return 'Just now';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(ts.toDate());
}

type OwnerTab = 'daily' | 'monthly' | 'events';

interface DailyBucket {
  dateKey: string;
  visitors: Set<string>;
  cleans: number;
  audioCount: number;
  videoCount: number;
}

interface MonthlyBucket {
  monthKey: string;
  visitors: Set<string>;
  activeDays: Set<string>;
  cleans: number;
  audioCount: number;
  videoCount: number;
}

export function AdminPanel() {
  const [logs, setLogs] = useState<UsageLogDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<OwnerTab>('daily');

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'usageLogs'),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as UsageLogDoc)
          .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setLogs(list);
        setLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'usageLogs'),
    );

    return () => unsub();
  }, []);

  const todayKey = useMemo(() => getIstDateKey(new Date()), []);
  const yesterdayKey = useMemo(
    () => getIstDateKey(new Date(Date.now() - 24 * 60 * 60 * 1000)),
    [],
  );
  const thirtyDaysAgoKey = useMemo(
    () => getIstDateKey(new Date(Date.now() - 29 * 24 * 60 * 60 * 1000)),
    [],
  );
  const currentMonthKey = todayKey.slice(0, 7);

  const { dailyRows, monthlyRows, summary, cleanEvents } = useMemo(() => {
    const dailyBuckets = new Map<string, DailyBucket>();
    const monthlyBuckets = new Map<string, MonthlyBucket>();
    const allVisitors = new Set<string>();
    const last30Visitors = new Set<string>();
    let last30Cleans = 0;
    let totalCleans = 0;
    const onlyCleans: UsageLogDoc[] = [];

    for (const item of logs) {
      if (!item.dateKey || !item.visitorId) continue;
      allVisitors.add(item.visitorId);

      const isWithin30Days = item.dateKey >= thirtyDaysAgoKey;
      if (isWithin30Days) {
        last30Visitors.add(item.visitorId);
      }

      // Daily bucket
      let dBucket = dailyBuckets.get(item.dateKey);
      if (!dBucket) {
        dBucket = {
          dateKey: item.dateKey,
          visitors: new Set<string>(),
          cleans: 0,
          audioCount: 0,
          videoCount: 0,
        };
        dailyBuckets.set(item.dateKey, dBucket);
      }
      dBucket.visitors.add(item.visitorId);

      // Monthly bucket
      const monthKey = item.dateKey.slice(0, 7);
      let mBucket = monthlyBuckets.get(monthKey);
      if (!mBucket) {
        mBucket = {
          monthKey,
          visitors: new Set<string>(),
          activeDays: new Set<string>(),
          cleans: 0,
          audioCount: 0,
          videoCount: 0,
        };
        monthlyBuckets.set(monthKey, mBucket);
      }
      mBucket.visitors.add(item.visitorId);
      mBucket.activeDays.add(item.dateKey);

      if (item.eventType === 'denoise') {
        dBucket.cleans += 1;
        mBucket.cleans += 1;
        totalCleans += 1;
        if (isWithin30Days) {
          last30Cleans += 1;
        }
        if (item.mediaType === 'video') {
          dBucket.videoCount += 1;
          mBucket.videoCount += 1;
        } else {
          dBucket.audioCount += 1;
          mBucket.audioCount += 1;
        }
        onlyCleans.push(item);
      }
    }

    const sortedDaily = Array.from(dailyBuckets.values())
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
      .map((b) => ({
        dateKey: b.dateKey,
        uniqueUsers: b.visitors.size,
        cleans: b.cleans,
        audioCount: b.audioCount,
        videoCount: b.videoCount,
      }));

    const sortedMonthly = Array.from(monthlyBuckets.values())
      .sort((a, b) => b.monthKey.localeCompare(a.monthKey))
      .map((b) => ({
        monthKey: b.monthKey,
        uniqueUsers: b.visitors.size,
        activeDays: b.activeDays.size,
        cleans: b.cleans,
        audioCount: b.audioCount,
        videoCount: b.videoCount,
      }));

    const todayBucket = dailyBuckets.get(todayKey);
    const thisMonthBucket = monthlyBuckets.get(currentMonthKey);

    return {
      dailyRows: sortedDaily,
      monthlyRows: sortedMonthly,
      cleanEvents: onlyCleans.slice(0, 100),
      summary: {
        todayUsers: todayBucket ? todayBucket.visitors.size : 0,
        todayCleans: todayBucket ? todayBucket.cleans : 0,
        last30Users: last30Visitors.size,
        last30Cleans,
        thisMonthUsers: thisMonthBucket ? thisMonthBucket.visitors.size : 0,
        thisMonthCleans: thisMonthBucket ? thisMonthBucket.cleans : 0,
        totalUniqueUsers: allVisitors.size,
        totalCleans,
      },
    };
  }, [logs, todayKey, thirtyDaysAgoKey, currentMonthKey]);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-amber-400">
            <ShieldCheck className="w-4 h-4" />
            <span>Private Owner Analytics · Visible Only to You</span>
          </div>
          <h1 className="text-3xl font-bold text-white tracking-tight">Daily &amp; Monthly Stats</h1>
          <p className="text-sm text-slate-400">
            Track daily, 30-day (1 month), and all-time users of Noise Cleaner AI. Only your owner
            Gmail can view these numbers.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300 shrink-0">
          <Lock className="w-3.5 h-3.5" />
          <span>Private to sanjeeta1320@gmail.com</span>
        </div>
      </div>

      {/* KPI Strip: Today, Last 30 Days (1 Month), This Month, All-Time */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 py-5 px-6 bg-[#12161E] border border-white/[0.08] rounded-xl">
        <div className="space-y-1">
          <p className="text-xs text-slate-400">Today&apos;s Users</p>
          <p className="text-2xl font-bold text-emerald-400 font-mono tabular-nums">
            {summary.todayUsers}
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums">
            {summary.todayCleans} files cleaned today
          </p>
        </div>
        <div className="space-y-1">
          <p className="text-xs text-slate-400">Last 30 Days (1 Month)</p>
          <p className="text-2xl font-bold text-amber-400 font-mono tabular-nums">
            {summary.last30Users}
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums">
            {summary.last30Cleans} files cleaned in 30d
          </p>
        </div>
        <div className="space-y-1">
          <p className="text-xs text-slate-400">This Calendar Month</p>
          <p className="text-2xl font-bold text-white font-mono tabular-nums">
            {summary.thisMonthUsers}
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums">
            {summary.thisMonthCleans} files cleaned
          </p>
        </div>
        <div className="space-y-1">
          <p className="text-xs text-slate-400">All-Time Users</p>
          <p className="text-2xl font-bold text-white font-mono tabular-nums">
            {summary.totalUniqueUsers}
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums">
            {summary.totalCleans} total files cleaned
          </p>
        </div>
      </div>

      {/* Tabs: Daily, Monthly, Recent */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#12161E] border border-white/[0.08] rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setTab('daily')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            tab === 'daily'
              ? 'bg-amber-500 text-slate-950 font-semibold'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <CalendarDays className="w-3.5 h-3.5" />
          <span>Daily ({dailyRows.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('monthly')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            tab === 'monthly'
              ? 'bg-amber-500 text-slate-950 font-semibold'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <CalendarRange className="w-3.5 h-3.5" />
          <span>Monthly ({monthlyRows.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('events')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
            tab === 'events'
              ? 'bg-amber-500 text-slate-950 font-semibold'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          <span>Recent Cleans ({cleanEvents.length})</span>
        </button>
      </div>

      {/* Daily Table */}
      {tab === 'daily' && (
        <section className="bg-[#12161E] border border-white/[0.08] rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-12 rounded bg-white/[0.04] animate-pulse" />
              ))}
            </div>
          ) : dailyRows.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Users className="w-7 h-7 text-slate-500 mx-auto" />
              <p className="text-sm text-slate-300 font-medium">No daily usage recorded yet.</p>
              <p className="text-xs text-slate-500">
                Numbers appear here automatically as people open and use the studio.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs text-slate-400">
                    <th className="py-3.5 px-6 font-medium">Date (IST)</th>
                    <th className="py-3.5 px-4 font-medium text-right">People Used</th>
                    <th className="py-3.5 px-4 font-medium text-right">Files Cleaned</th>
                    <th className="py-3.5 px-4 font-medium text-right">Audio</th>
                    <th className="py-3.5 px-6 font-medium text-right">Video</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {dailyRows.map((row) => (
                    <tr key={row.dateKey} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 px-6 font-medium text-white whitespace-nowrap">
                        {formatDateLabel(row.dateKey, todayKey, yesterdayKey)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-emerald-400 font-semibold">
                        {row.uniqueUsers}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-amber-400 font-semibold">
                        {row.cleans}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                        {row.audioCount}
                      </td>
                      <td className="py-3.5 px-6 text-right font-mono tabular-nums text-slate-300">
                        {row.videoCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Monthly Table */}
      {tab === 'monthly' && (
        <section className="bg-[#12161E] border border-white/[0.08] rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-12 rounded bg-white/[0.04] animate-pulse" />
              ))}
            </div>
          ) : monthlyRows.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <CalendarRange className="w-7 h-7 text-slate-500 mx-auto" />
              <p className="text-sm text-slate-300 font-medium">No monthly data yet.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs text-slate-400">
                    <th className="py-3.5 px-6 font-medium">Month</th>
                    <th className="py-3.5 px-4 font-medium text-right">Unique Users</th>
                    <th className="py-3.5 px-4 font-medium text-right">Active Days</th>
                    <th className="py-3.5 px-4 font-medium text-right">Files Cleaned</th>
                    <th className="py-3.5 px-4 font-medium text-right">Audio</th>
                    <th className="py-3.5 px-6 font-medium text-right">Video</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {monthlyRows.map((row) => (
                    <tr key={row.monthKey} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 px-6 font-medium text-white whitespace-nowrap">
                        {formatMonthLabel(row.monthKey, currentMonthKey)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-emerald-400 font-semibold">
                        {row.uniqueUsers}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                        {row.activeDays}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-amber-400 font-semibold">
                        {row.cleans}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                        {row.audioCount}
                      </td>
                      <td className="py-3.5 px-6 text-right font-mono tabular-nums text-slate-300">
                        {row.videoCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Recent Cleans Table */}
      {tab === 'events' && (
        <section className="bg-[#12161E] border border-white/[0.08] rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-12 rounded bg-white/[0.04] animate-pulse" />
              ))}
            </div>
          ) : cleanEvents.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <AudioWaveform className="w-7 h-7 text-slate-500 mx-auto" />
              <p className="text-sm text-slate-400">No audio or video cleans logged yet.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs text-slate-400">
                    <th className="py-3.5 px-6 font-medium">Type</th>
                    <th className="py-3.5 px-4 font-medium">Profile</th>
                    <th className="py-3.5 px-4 font-medium text-right">Duration</th>
                    <th className="py-3.5 px-4 font-medium">Date</th>
                    <th className="py-3.5 px-6 font-medium text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {cleanEvents.map((ev) => (
                    <tr key={ev.logId} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-6 text-white capitalize font-medium">
                        {ev.mediaType}
                      </td>
                      <td className="py-3 px-4 text-slate-300 capitalize">{ev.mode}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-300">
                        {ev.durationSec > 0 ? `${Math.round(ev.durationSec)}s` : '—'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-400 font-mono">{ev.dateKey}</td>
                      <td className="py-3 px-6 text-right text-xs text-slate-400 tabular-nums whitespace-nowrap">
                        {formatTimestamp(ev.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
