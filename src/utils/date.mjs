const indiaDateTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

const isoDateTime = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})(?:[T ](?<hour>\d{2}):(?<minute>\d{2})(?::(?<second>\d{2})(?:\.\d+)?)?(?<zone>Z|[+-]\d{2}:?\d{2})?)?$/i;
const wallTime = /^(?<hour>\d{2}):(?<minute>\d{2})(?::(?<second>\d{2})(?:\.\d+)?)?$/;

function isValidTime({ hour = '00', minute = '00', second = '00' }) {
  return Number(hour) < 24 && Number(minute) < 60 && Number(second) < 60;
}

function dateTimeParts(value) {
  if (typeof value === 'string') {
    value = value.trim();
    const time = value.match(wallTime)?.groups;
    if (time) return isValidTime(time) ? time : null;

    const parts = value.match(isoDateTime)?.groups;
    if (!parts) return null;

    const { year, month, day, zone } = parts;
    const calendarDate = new Date(`${year}-${month}-${day}T00:00:00Z`);
    if (!Number(year) || calendarDate.getUTCDate() !== Number(day) || !isValidTime(parts)) return null;

    // A calendar date or local form value keeps the day and clock time as entered.
    if (!zone) return parts;
    value = new Date(value.replace(' ', 'T'));
  }

  if (typeof value === 'number') value = new Date(value);
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) return null;

  return Object.fromEntries(indiaDateTime.formatToParts(value).map(({ type, value }) => [type, value]));
}

function displayDate({ day, month, year }) {
  return `${day}/${month}/${year.padStart(4, '0')}`;
}

function displayTime({ hour, minute, second = '00' }) {
  const hour24 = Number(hour);
  const hour12 = String(hour24 % 12 || 12).padStart(2, '0');
  return `${hour12}:${minute}:${second} ${hour24 < 12 ? 'AM' : 'PM'}`;
}

export function formatDate(value, fallback = '—') {
  const parts = dateTimeParts(value);
  return parts?.year ? displayDate(parts) : fallback;
}

export function formatTime(value, fallback = '—') {
  const parts = dateTimeParts(value);
  return parts?.hour ? displayTime(parts) : fallback;
}

export function formatDateTime(value, fallback = '—') {
  const parts = dateTimeParts(value);
  if (!parts?.year) return fallback;
  const date = displayDate(parts);
  return parts.hour ? `${date} ${displayTime(parts)}` : date;
}
