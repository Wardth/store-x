import { storeConfig } from '@/config/store-config';
import type { AppLanguage } from '@/i18n/config';
import type { DeliveryTimeSlot } from '@/types';

/** Delivery slots are daily HH:MM values interpreted in the store timezone. */
export const DELIVERY_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface StoreDateParts {
  /** Store-local date as YYYY-MM-DD. */
  date: string;
  /** Minutes elapsed since store-local midnight. */
  minutes: number;
}

/** Current date/time converted to the store timezone without external libraries. */
export function getStoreDateParts(now: Date = new Date()): StoreDateParts {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: storeConfig.timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);

  const value = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '00';

  const hour = Number(value('hour')) % 24;
  const minute = Number(value('minute'));

  return {
    date: `${value('year')}-${value('month')}-${value('day')}`,
    minutes: hour * 60 + minute,
  };
}

/** Adds whole days to a YYYY-MM-DD date string using UTC math (no DST drift). */
export function addStoreDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/** The two dates a buyer may schedule a delivery for. */
export function getDeliveryDateOptions(now: Date = new Date()): { today: string; tomorrow: string } {
  const { date: today } = getStoreDateParts(now);
  return { today, tomorrow: addStoreDays(today, 1) };
}

export function timeToMinutes(time: string): number | null {
  if (!DELIVERY_TIME_PATTERN.test(time)) return null;
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

/** True when the slot time has already passed for the given store-local date. */
export function isSlotTimePassed(time: string, date: string, now: Date = new Date()): boolean {
  const storeNow = getStoreDateParts(now);
  if (date !== storeNow.date) return false;
  const slotMinutes = timeToMinutes(time);
  if (slotMinutes === null) return true;
  return slotMinutes <= storeNow.minutes;
}

export function isDeliveryDateAllowed(date: string, now: Date = new Date()): boolean {
  const { today, tomorrow } = getDeliveryDateOptions(now);
  return date === today || date === tomorrow;
}

/** Active slots that can still be picked for the selected date. */
export function getAvailableSlotsForDate(
  slots: DeliveryTimeSlot[],
  date: string,
  now: Date = new Date(),
): DeliveryTimeSlot[] {
  const { date: today } = getStoreDateParts(now);
  if (date < today) return [];

  return slots
    .filter((slot) => slot.is_active)
    .filter((slot) => date > today || !isSlotTimePassed(slot.time_of_day, date, now))
    .sort(
      (a, b) => a.sort_order - b.sort_order || a.time_of_day.localeCompare(b.time_of_day),
    );
}

/** Human-readable store-local date, e.g. "Sen, 15 Des" / "Mon, Dec 15". */
export function formatStoreDate(language: AppLanguage, date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  if (!year || !month || !day) return date;
  const parsed = new Date(Date.UTC(year, month - 1, day, 12));
  return new Intl.DateTimeFormat(language, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(parsed);
}

/** Formats a stored delivery snapshot for UI and PDF output. */
export function formatDeliverySchedule(
  language: AppLanguage,
  date: string | null,
  time: string | null,
): string | null {
  if (!date && !time) return null;
  const dateLabel = date ? formatStoreDate(language, date) : '';
  return [dateLabel, time].filter(Boolean).join(', ');
}
