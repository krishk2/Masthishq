// Date and time helpers for the caregiver reminders screen.
// Everything here works in the browser's local time zone.

const pad = (n) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' for a Date, in local time (what <input type="date"> uses). */
export const toDateInput = (date) =>
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** 'HH:MM' for a Date, in local time (what <input type="time"> uses). */
export const toTimeInput = (date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

/** Local Date from date and time input values, or null if either is missing or invalid. */
export const fromInputs = (dateStr, timeStr) => {
    if (!dateStr || !timeStr) return null;
    const [y, m, d] = dateStr.split('-').map(Number);
    const [hh, mm] = timeStr.split(':').map(Number);
    if ([y, m, d, hh, mm].some((n) => Number.isNaN(n))) return null;
    const date = new Date(y, m - 1, d, hh, mm, 0, 0);
    return Number.isNaN(date.getTime()) ? null : date;
};

/** ISO-8601 with the local offset, e.g. '2026-12-12T20:00:00+05:30'. */
export const toIsoWithOffset = (date) => {
    const offsetMin = -date.getTimezoneOffset();
    const sign = offsetMin >= 0 ? '+' : '-';
    const abs = Math.abs(offsetMin);
    return (
        `${toDateInput(date)}T${toTimeInput(date)}:00` +
        `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
    );
};

/**
 * A sensible default time for a new reminder: the next whole hour,
 * or the one after if the next is less than 15 minutes away.
 */
export const defaultNextSlot = (now = new Date()) => {
    const slot = new Date(now);
    slot.setMinutes(0, 0, 0);
    slot.setHours(slot.getHours() + 1);
    if (slot.getTime() - now.getTime() < 15 * 60 * 1000) {
        slot.setHours(slot.getHours() + 1);
    }
    return slot;
};

/** For a daily reminder: the next time this clock time comes round (today if still ahead, else tomorrow). */
export const nextDailyOccurrence = (timeStr, now = new Date()) => {
    const today = fromInputs(toDateInput(now), timeStr);
    if (!today) return null;
    if (today.getTime() <= now.getTime()) today.setDate(today.getDate() + 1);
    return today;
};

/** Parse an ISO string from the server; null if missing or invalid. */
export const parseIso = (iso) => {
    if (!iso) return null;
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? null : date;
};

/** '8:00 pm' */
export const formatClock = (date) => {
    const h = date.getHours();
    return `${h % 12 || 12}:${pad(date.getMinutes())} ${h < 12 ? 'am' : 'pm'}`;
};

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

/** 'Today', 'Tomorrow', 'Yesterday', 'Friday', 'Mon 4 Jan' or 'Mon 4 Jan 2027'. */
export const formatDay = (date, now = new Date()) => {
    const days = Math.round((startOfDay(date) - startOfDay(now)) / 86400000);
    if (days === 0) return 'Today';
    if (days === 1) return 'Tomorrow';
    if (days === -1) return 'Yesterday';
    if (days > 1 && days < 7) return date.toLocaleDateString(undefined, { weekday: 'long' });
    const opts = { weekday: 'short', day: 'numeric', month: 'short' };
    if (date.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
    return date.toLocaleDateString(undefined, opts);
};

/** Plain-words time for a reminder: 'Today 8:00 pm', 'Every day at 8:00 am', ... */
export const describeDue = (reminder, now = new Date()) => {
    const due = parseIso(reminder?.due_at);
    const daily = reminder?.repeat === 'daily';
    if (due) {
        return daily ? `Every day at ${formatClock(due)}` : `${formatDay(due, now)} ${formatClock(due)}`;
    }
    if (reminder?.due_time) {
        return daily ? `Every day, "${reminder.due_time}"` : `"${reminder.due_time}" (no exact time saved)`;
    }
    return daily ? 'Every day (no time set)' : 'No time set';
};

/** Machine-readable value for <time dateTime>, or undefined. */
export const dueDateTimeAttr = (reminder) => parseIso(reminder?.due_at)?.toISOString();

export const browserTimezone = () => {
    try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
        return 'UTC';
    }
};
