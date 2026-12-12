"""
Turning a reminder's time, as a family member types or says it, into an
absolute UTC instant.

A small hand-written parser (no extra dependency) so the accepted phrases are
explicit and predictable:

    "8 pm", "8:30pm", "8.30 p.m.", "20:30", "at 8"      -> next occurrence
    "tomorrow 9am", "today at 6 pm", "tonight", "tomorrow morning"
    "monday 10am", "next friday at 5 pm", "dec 25 9am", "2026-12-25 18:00"
    "in 2 hours", "in 30 minutes", "in an hour", "in half an hour"
    "every day at 8 am", "daily 8am", "8 pm every day", "every morning"
    ISO-8601: "2026-12-12T20:00:00+05:30", "2026-12-12T14:30:00Z",
              "2026-12-12T20:00" (no offset: the family's local time)

Rules:
- Times are read in the family's timezone (an IANA name such as Asia/Kolkata).
- A time of day with no date that has already passed today means tomorrow.
- "at 8" (no am/pm) means whichever of 8 am / 8 pm comes next.
- A date with no time ("tomorrow") means 9:00 am; "morning" 9:00,
  "afternoon" 14:00, "evening" 18:00, "night"/"tonight" 21:00.
- Daily reminders always get the next future occurrence.
- A one-off time that is clearly in the past (more than a minute ago) is an
  error in strict mode (the caregiver API) and allowed otherwise (voice).
"""
import re
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone as dt_timezone
from typing import Optional, Tuple
from zoneinfo import ZoneInfo

UTC = dt_timezone.utc
DEFAULT_TIMEZONE = "Asia/Kolkata"
REPEAT_NONE = "none"
REPEAT_DAILY = "daily"
REPEAT_VALUES = (REPEAT_NONE, REPEAT_DAILY)
PAST_GRACE = timedelta(seconds=60)
DEFAULT_HOUR = 9
MAX_AHEAD = timedelta(days=366 * 2)


class ReminderTimeError(ValueError):
    """The reminder time could not be understood. The message is safe to show to users."""


@dataclass(frozen=True)
class Schedule:
    due_at: datetime  # timezone-aware, UTC
    repeat: str       # "none" | "daily"
    timezone: str     # IANA name
    local_time: str   # "HH:MM" wall-clock time in `timezone`, kept so daily repeats stay at it


# --- helpers -----------------------------------------------------------------

def utc_now() -> datetime:
    return datetime.now(UTC)


def get_zone(name: Optional[str]) -> ZoneInfo:
    """ZoneInfo for an IANA name (default Asia/Kolkata); ReminderTimeError if unknown."""
    key = (name or "").strip() or DEFAULT_TIMEZONE
    try:
        return ZoneInfo(key)
    except Exception:
        shown = key if len(key) <= 64 else key[:64] + "..."
        raise ReminderTimeError(f"Unknown timezone '{shown}'. Use an IANA name such as Asia/Kolkata.")


def normalize_timezone(name: Optional[str]) -> str:
    return get_zone(name).key


def normalize_repeat(value: Optional[str]) -> str:
    v = (value or "").strip().lower() or REPEAT_NONE
    if v not in REPEAT_VALUES:
        raise ReminderTimeError("repeat must be 'none' or 'daily'.")
    return v


def to_iso_utc(dt: Optional[datetime]) -> Optional[str]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_iso_utc(value) -> Optional[datetime]:
    """Stored ISO string (or epoch number) -> aware UTC datetime; None if missing/invalid."""
    if value is None or value == "":
        return None
    try:
        if isinstance(value, (int, float)):
            return datetime.fromtimestamp(float(value), UTC)
        dt = datetime.fromisoformat(str(value).strip().replace("Z", "+00:00").replace("z", "+00:00"))
    except (ValueError, TypeError, OverflowError, OSError):
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _local(d: date, hour: int, minute: int, tz: ZoneInfo) -> datetime:
    """Wall-clock time on a date in tz, as UTC (zoneinfo handles DST offsets)."""
    return datetime(d.year, d.month, d.day, hour, minute, tzinfo=tz).astimezone(UTC)


def _hhmm(local_time: Optional[str]) -> Optional[Tuple[int, int]]:
    m = re.fullmatch(r"(\d{1,2}):(\d{2})", (local_time or "").strip())
    if not m:
        return None
    h, mi = int(m.group(1)), int(m.group(2))
    return (h, mi) if h < 24 and mi < 60 else None


def next_daily(due_at: datetime, tz_name: Optional[str], local_time: Optional[str] = None,
               now: Optional[datetime] = None) -> datetime:
    """
    The next occurrence of a daily reminder after `now`, at the same wall-clock
    time in the family's timezone (so 8 am stays 8 am across DST changes).
    """
    tz = get_zone(tz_name)
    now = now or utc_now()
    local = due_at.astimezone(tz)
    hm = _hhmm(local_time) or (local.hour, local.minute)
    d = max(local.date(), now.astimezone(tz).date() - timedelta(days=2))
    while True:
        d += timedelta(days=1)
        candidate = _local(d, hm[0], hm[1], tz)
        if candidate > now:
            return candidate


def describe(due_at: Optional[datetime], tz_name: Optional[str], repeat: str = REPEAT_NONE) -> str:
    """Short human wording, e.g. '8:00 PM, Sat 12 Dec' or 'every day at 8:00 AM'."""
    if due_at is None:
        return "No time currently"
    try:
        local = due_at.astimezone(get_zone(tz_name))
    except ReminderTimeError:
        local = due_at
    clock = local.strftime("%I:%M %p").lstrip("0")
    if repeat == REPEAT_DAILY:
        return f"every day at {clock}"
    return f"{clock}, {local.strftime('%a')} {local.day} {local.strftime('%b')}"


# --- vocabulary --------------------------------------------------------------

_NUMBER_WORDS = {
    "a": 1, "an": 1, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6,
    "seven": 7, "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12,
    "fifteen": 15, "twenty": 20, "thirty": 30, "forty": 40, "forty five": 45, "forty-five": 45,
    "sixty": 60, "ninety": 90,
}
_UNIT_SECONDS = {"m": 60, "h": 3600, "d": 86400}

_WEEKDAYS = {
    "monday": 0, "mon": 0, "tuesday": 1, "tue": 1, "tues": 1, "wednesday": 2, "wed": 2,
    "thursday": 3, "thu": 3, "thur": 3, "thurs": 3, "friday": 4, "fri": 4,
    "saturday": 5, "sat": 5, "sunday": 6, "sun": 6,
}
_MONTHS = {
    "january": 1, "jan": 1, "february": 2, "feb": 2, "march": 3, "mar": 3, "april": 4, "apr": 4,
    "may": 5, "june": 6, "jun": 6, "july": 7, "jul": 7, "august": 8, "aug": 8,
    "september": 9, "sept": 9, "sep": 9, "october": 10, "oct": 10, "november": 11, "nov": 11,
    "december": 12, "dec": 12,
}
# period -> (default hour, am/pm hint)
_PERIODS = {"morning": (9, "am"), "afternoon": (14, "pm"), "evening": (18, "pm"), "night": (21, "pm")}

_FILLERS = {"at", "on", "by", "around", "about", "the", "this", "of", "in", "for", "sharp",
            "o'clock", "oclock", "o", "clock", "hrs", "-", "@", "and", "from", "now", "starting"}

_ISO_FULL = re.compile(
    r"^\d{4}-\d{2}-\d{2}[tT ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:[zZ]|[+-]\d{2}:?\d{2})?$")
_DAILY = re.compile(r"\b(?:every\s*day|everyday|daily|each\s+day)\b")
_EVERY_PERIOD = re.compile(r"\b(?:every|each)\s+(morning|afternoon|evening|night)\b")
_MONTH_NAMES = "|".join(sorted(_MONTHS, key=len, reverse=True))
_WEEKDAY_NAMES = "|".join(sorted(_WEEKDAYS, key=len, reverse=True))
_QTY = r"(\d+(?:\.\d+)?|forty[\s-]five|" + "|".join(sorted(_NUMBER_WORDS, key=len, reverse=True)) + r")"
_UNIT = r"(minutes?|mins?|m|hours?|hrs?|h|days?|d)"
_REL_PIECE = re.compile(_QTY + r"\s*" + _UNIT + r"\b")


def _normalize(text: str) -> str:
    s = text.strip().lower()
    s = re.sub(r"\ba\.\s?m\.?", "am", s)
    s = re.sub(r"\bp\.\s?m\.?", "pm", s)
    s = re.sub(r"[,;!?]+", " ", s)
    s = re.sub(r"\.$", "", s.strip())
    return re.sub(r"\s+", " ", s).strip()


def _cut(s: str, m: re.Match) -> str:
    return (s[:m.start()] + " " + s[m.end():]).strip()


def _parse_relative(rest: str) -> Optional[timedelta]:
    rest = rest.strip()
    if re.fullmatch(r"half an? hour|half hour", rest):
        return timedelta(minutes=30)
    if re.fullmatch(r"(?:an?|one) hour and a half|(?:an?|one) and a half hours?", rest):
        return timedelta(minutes=90)
    rest = re.sub(r"\s+", " ", re.sub(r"\band\b", " ", rest)).strip()
    total, pos = 0.0, 0
    for piece in _REL_PIECE.finditer(rest):
        if rest[pos:piece.start()].strip():
            return None
        qty_text = piece.group(1).replace("-", " ")
        qty = float(qty_text) if qty_text[0].isdigit() else _NUMBER_WORDS.get(qty_text)
        if qty is None:
            return None
        total += qty * _UNIT_SECONDS[piece.group(2)[0]]
        pos = piece.end()
    if pos == 0 or rest[pos:].strip():
        return None
    return timedelta(seconds=total)


# --- main entry point --------------------------------------------------------

def parse_due_time(text: Optional[str], tz_name: Optional[str] = None, now: Optional[datetime] = None,
                   repeat: Optional[str] = None, strict: bool = True) -> Schedule:
    """
    Parse a reminder time into a Schedule (absolute UTC instant + repeat).
    Raises ReminderTimeError with a user-facing message if it cannot.
    `repeat="daily"` (or words like "every day" in the text) makes it a daily reminder.
    """
    tz = get_zone(tz_name)
    repeat = normalize_repeat(repeat)
    now = (now or utc_now()).astimezone(UTC)
    raw = (text or "").strip()
    if not raw:
        raise ReminderTimeError("Please give a time for the reminder, for example '8 pm' or 'tomorrow 9am'.")
    if len(raw) > 100:
        raise ReminderTimeError("That reminder time is too long. Try something like '8 pm' or 'tomorrow 9am'.")

    # ISO-8601 with a time (with or without offset).
    if _ISO_FULL.match(raw):
        try:
            dt = datetime.fromisoformat(raw.upper().replace("Z", "+00:00"))
        except ValueError:
            raise ReminderTimeError(f"'{raw}' is not a valid date and time.")
        due = dt.replace(tzinfo=tz).astimezone(UTC) if dt.tzinfo is None else dt.astimezone(UTC)
        return _finish(due, repeat, tz, now, strict, raw)

    s = _normalize(raw)

    # Repeats: "every day", "daily", "every morning", ...
    m = _EVERY_PERIOD.search(s)
    if m:
        repeat = REPEAT_DAILY
        s = (s[:m.start()] + " " + m.group(1) + " " + s[m.end():]).strip()
    m = _DAILY.search(s)
    if m:
        repeat = REPEAT_DAILY
        s = _cut(s, m)
    s = re.sub(r"\s+", " ", s).strip()

    # Relative: "in 2 hours", "after 30 minutes".
    m = re.match(r"^(?:in|after)\s+(.+)$", s)
    if m:
        delta = _parse_relative(m.group(1))
        if delta is not None:
            if delta <= timedelta(0) or delta > MAX_AHEAD:
                raise ReminderTimeError("Please choose a time between now and two years ahead.")
            due = (now + delta).replace(microsecond=0)
            return _finish(due, repeat, tz, now, strict, raw)

    now_local = now.astimezone(tz)
    today = now_local.date()
    day: Optional[date] = None      # explicit calendar date
    day_offset: Optional[int] = None  # today / tomorrow
    weekday: Optional[Tuple[int, bool]] = None  # (weekday, "next")
    year_given = True
    period: Optional[str] = None
    fixed: Optional[Tuple[int, int]] = None  # noon / midnight
    midnight = False

    # Calendar dates.
    m = re.search(r"\b(\d{4})-(\d{1,2})-(\d{1,2})\b", s)
    if m:
        day = _make_date(int(m.group(1)), int(m.group(2)), int(m.group(3)), raw)
        s = _cut(s, m)
    else:
        m = (re.search(r"\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(" + _MONTH_NAMES + r")\b(?:\s+(\d{4})\b)?", s)
             or None)
        if m:
            dd, mm, yy = int(m.group(1)), _MONTHS[m.group(2)], m.group(3)
        else:
            m = re.search(r"\b(" + _MONTH_NAMES + r")\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:\s+(\d{4})\b)?", s)
            if m:
                dd, mm, yy = int(m.group(2)), _MONTHS[m.group(1)], m.group(3)
        if m:
            year_given = yy is not None
            day = _make_date(int(yy) if yy else today.year, mm, dd, raw)
            s = _cut(s, m)

    # Relative days.
    for pattern, offset in ((r"\bday after tomorrow\b", 2),
                            (r"\b(?:tomorrow|tomorow|tommorow|tommorrow|tmrw|tmr)\b", 1),
                            (r"\btoday\b", 0), (r"\btonight\b", 0)):
        m = re.search(pattern, s)
        if m:
            if day is not None or day_offset is not None:
                raise ReminderTimeError(f"'{raw}' has more than one day in it.")
            day_offset = offset
            if "tonight" in m.group(0):
                period = "night"
            s = _cut(s, m)

    m = re.search(r"\b(next|this)?\s*\b(" + _WEEKDAY_NAMES + r")\b", s)
    if m:
        if day is not None or day_offset is not None:
            raise ReminderTimeError(f"'{raw}' has more than one day in it.")
        weekday = (_WEEKDAYS[m.group(2)], m.group(1) == "next")
        s = _cut(s, m)

    # Noon / midnight.
    m = re.search(r"\b(?:12\s*)?(noon|midday|midnight)\b", s)
    if m:
        midnight = m.group(1) == "midnight"
        fixed = (0, 0) if midnight else (12, 0)
        s = _cut(s, m)

    # Parts of the day.
    m = re.search(r"\b(morning|afternoon|evening|night)\b", s)
    if m:
        period = m.group(1)
        s = _cut(s, m)

    # Clock time: "8", "8pm", "8:30 pm", "20:30", "8.30am".
    times = list(re.finditer(r"(?<![\d:.])(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?(?![\d:.])", s))
    if len(times) > 1:
        raise ReminderTimeError(f"'{raw}' has more than one time in it.")
    clock = None
    if times:
        t = times[0]
        clock = (t.group(1), int(t.group(2) or 0), t.group(3))
        s = _cut(s, t)
        if fixed is not None:
            raise ReminderTimeError(f"'{raw}' has more than one time in it.")

    leftovers = [w for w in s.split() if w not in _FILLERS]
    if leftovers:
        raise ReminderTimeError(
            f"Sorry, I could not understand the time '{raw}'. "
            "Try something like '8 pm', 'tomorrow 9am', 'in 2 hours' or 'every day at 8 am'.")

    # Resolve the hour.
    hours: list  # candidate hours in preference order
    minute = 0
    if clock:
        hour_text, minute, meridiem = clock
        hour = int(hour_text)
        if minute > 59:
            raise ReminderTimeError(f"'{raw}' is not a valid time.")
        hint = meridiem or (_PERIODS[period][1] if period else None)
        if meridiem:
            if not 1 <= hour <= 12:
                raise ReminderTimeError(f"'{raw}' is not a valid time.")
            hours = [hour % 12 + (12 if meridiem == "pm" else 0)]
        elif hint == "pm":
            # "8 in the evening" -> 20:00; "2 at night" -> 02:00
            if period == "night" and hour <= 4:
                hours = [hour]
            else:
                hours = [hour + 12 if 1 <= hour <= 11 else hour]
        elif hint == "am" or hour == 0 or hour >= 12 or hour_text.startswith("0"):
            hours = [hour]
        else:
            hours = [hour, hour + 12]  # "at 8": whichever comes next
        if any(h > 23 for h in hours):
            raise ReminderTimeError(f"'{raw}' is not a valid time.")
    elif fixed:
        hours, minute = [fixed[0]], fixed[1]
    elif period:
        hours = [_PERIODS[period][0]]
    elif day is not None or day_offset is not None or weekday is not None:
        hours = [DEFAULT_HOUR]
    else:
        raise ReminderTimeError(
            f"Sorry, I could not find a time in '{raw}'. "
            "Try something like '8 pm', 'tomorrow 9am', 'in 2 hours' or 'every day at 8 am'.")

    def first_future(d: date) -> Tuple[datetime, bool]:
        options = [_local(d, h, minute, tz) for h in hours]
        for o in options:
            if o > now:
                return o, True
        return options[0], False

    # Midnight with a day ("tomorrow midnight") means the end of that day.
    shift = timedelta(days=1) if midnight and (day is not None or day_offset is not None or weekday) else timedelta(0)

    if day is not None:
        due, _ = first_future(day + shift)
        if not year_given and due < now - PAST_GRACE:
            due, _ = first_future(_make_date(day.year + 1, day.month, day.day, raw) + shift)
    elif weekday is not None:
        wd, is_next = weekday
        delta = (wd - today.weekday()) % 7
        if is_next and delta == 0:
            delta = 7
        due, ok = first_future(today + timedelta(days=delta) + shift)
        if not ok and delta == 0:
            due, _ = first_future(today + timedelta(days=7) + shift)
    elif day_offset is not None:
        due, _ = first_future(today + timedelta(days=day_offset) + shift)
    else:
        # A time of day only: next occurrence (tomorrow if already passed today).
        due, ok = first_future(today)
        if not ok:
            due, _ = first_future(today + timedelta(days=1))

    return _finish(due, repeat, tz, now, strict, raw)


def _make_date(y: int, m: int, d: int, raw: str) -> date:
    try:
        return date(y, m, d)
    except ValueError:
        raise ReminderTimeError(f"'{raw}' is not a valid date.")


def _finish(due: datetime, repeat: str, tz: ZoneInfo, now: datetime, strict: bool, raw: str) -> Schedule:
    local = due.astimezone(tz)
    local_time = f"{local.hour:02d}:{local.minute:02d}"
    if repeat == REPEAT_DAILY:
        if due <= now:
            due = next_daily(due, tz.key, local_time, now)
    elif due < now - PAST_GRACE and strict:
        raise ReminderTimeError("That time has already passed. Please choose a time in the future.")
    if due - now > MAX_AHEAD:
        raise ReminderTimeError("Please choose a time within the next two years.")
    return Schedule(due_at=due.astimezone(UTC), repeat=repeat, timezone=tz.key, local_time=local_time)


__all__ = [
    "DEFAULT_TIMEZONE", "REPEAT_NONE", "REPEAT_DAILY", "REPEAT_VALUES", "ReminderTimeError", "Schedule",
    "parse_due_time", "next_daily", "get_zone", "normalize_timezone", "normalize_repeat",
    "to_iso_utc", "parse_iso_utc", "utc_now", "describe",
]
