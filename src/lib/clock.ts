// The only file in the app that reads the date. Everything else asks a `Clock`, so tests can
// give it a fixed day.
import { firstOfMonth, isIsoDate } from './dates';

export interface Clock {
  /** Today's date on this device, as `YYYY-MM-DD`. */
  today(): string;
  /** The first day of the current month, as `YYYY-MM-DD`. */
  thisMonth(): string;
  /** The current instant in milliseconds, for comparing with a time stamp such as a link's expiry. */
  nowMs(): number;
}

const two = (n: number) => String(n).padStart(2, '0');

/** A clock over a function that returns the current instant. The date is the device's local date. */
export function createClock(now: () => Date): Clock {
  const today = () => {
    const d = now();
    return `${String(d.getFullYear()).padStart(4, '0')}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  };
  return { today, thisMonth: () => firstOfMonth(today()), nowMs: () => now().getTime() };
}

/** The current instant. */
export const systemNow = (): Date => new Date();

/** Today's date in Lusaka (UTC+2, no daylight saving), for server code that has no device date. */
export function lusakaToday(now: () => Date = systemNow): string {
  const d = new Date(now().getTime() + 7_200_000);
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`;
}

export const systemClock: Clock = createClock(systemNow);

/** A clock that always says the same day. For tests. */
export function fixedClock(date: string): Clock {
  if (!isIsoDate(date)) throw new RangeError(`"${date}" is not a date in the form YYYY-MM-DD.`);
  return { today: () => date, thisMonth: () => firstOfMonth(date), nowMs: () => Date.parse(`${date}T12:00:00Z`) };
}

/** A time stamp read as Lusaka time (UTC+2, no daylight saving): `14:05`, the day of the month and the month (1 to 12). */
export function lusakaClock(iso: string): { time: string; day: number; month: number } {
  const d = new Date(Date.parse(iso) + 7_200_000);
  return { time: `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`, day: d.getUTCDate(), month: d.getUTCMonth() + 1 };
}
