import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import type { IsolationMode } from '../types';

const VISITOR_ID_KEY = 'nc_visitor_id_v1';
const LAST_VISIT_DATE_KEY = 'nc_last_visit_date_v1';

export function getIstDateKey(date: Date = new Date()): string {
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) {
      return formatted;
    }
  } catch {
    // Fallback below if Intl timezone is unavailable
  }
  return date.toISOString().slice(0, 10);
}

function makeSafeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60);
}

export function getOrCreateVisitorId(): string {
  try {
    const existing = window.localStorage.getItem(VISITOR_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const created = makeSafeId('v');
    window.localStorage.setItem(VISITOR_ID_KEY, created);
    return created;
  } catch {
    return makeSafeId('v');
  }
}

export async function recordDailyVisit(): Promise<void> {
  try {
    const dateKey = getIstDateKey();
    const lastDate = window.localStorage.getItem(LAST_VISIT_DATE_KEY);
    if (lastDate === dateKey) {
      return;
    }

    const visitorId = getOrCreateVisitorId();
    const logId = makeSafeId(`vis_${dateKey.replace(/-/g, '')}`);

    await setDoc(doc(db, 'usageLogs', logId), {
      logId,
      dateKey,
      visitorId,
      eventType: 'visit',
      mediaType: 'none',
      mode: 'none',
      durationSec: 0,
      createdAt: serverTimestamp(),
    });

    window.localStorage.setItem(LAST_VISIT_DATE_KEY, dateKey);
  } catch {
    // Never interrupt studio usage if analytics logging fails or is blocked
  }
}

export async function recordDenoiseUsage(
  mediaType: 'audio' | 'video',
  mode: IsolationMode,
  durationSec: number,
): Promise<void> {
  try {
    const dateKey = getIstDateKey();
    const visitorId = getOrCreateVisitorId();
    const logId = makeSafeId(`cln_${dateKey.replace(/-/g, '')}`);
    const safeDuration = Math.max(0, Math.min(14400, Number(durationSec) || 0));

    await setDoc(doc(db, 'usageLogs', logId), {
      logId,
      dateKey,
      visitorId,
      eventType: 'denoise',
      mediaType,
      mode,
      durationSec: safeDuration,
      createdAt: serverTimestamp(),
    });

    window.localStorage.setItem(LAST_VISIT_DATE_KEY, dateKey);
  } catch {
    // Never interrupt media download if analytics logging fails
  }
}
