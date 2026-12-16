import { formatDisplayName } from '@/utils/displayName.mjs';
import { formatDate, formatDateTime } from './formatters';

export const MIXING_GRADES = [
  { value: '1260', label: '1260 °C' },
  { value: '1425', label: '1425 °C' },
];

const displayWeight = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 6 });
const factoryClock = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function mixingGradeLabel(value) {
  return MIXING_GRADES.find(option => option.value === value)?.label || '—';
}

export function mixingWeight(value) {
  return value == null || !Number.isFinite(Number(value)) ? '—' : `${displayWeight.format(Number(value))} kg`;
}

export function shotDisplayName(name) {
  return name?.replace(/\b(?:shorts?|shots?)\b(?:\s+recoverable by-product\b)?/gi, 'Shot');
}

export function mixingMaterialName(material) {
  const displayName = formatDisplayName(material.name);
  const name = (material.family === 'SHORTS' ? shotDisplayName(displayName) : displayName) || material.sku || '—';
  const grade = material.chemicalGrade;
  return grade && !name.toLowerCase().includes(String(grade).toLowerCase()) ? `${name} · ${grade}` : name;
}

export function factoryDateTime(value) {
  const fields = Object.fromEntries(factoryClock.formatToParts(value).map(part => [part.type, part.value]));
  return { date: `${fields.year}-${fields.month}-${fields.day}`, time: `${fields.hour}:${fields.minute}` };
}

export function mixingDateTime({ date, time, at }) {
  if (!date) return formatDateTime(at);
  return time ? formatDateTime(`${date}T${time}+05:30`) : formatDate(date);
}

export function operationDateError(date, time, { maxAt = Date.now(), minDate } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Enter a valid date (IST).';
  if (time && !/^\d{2}:\d{2}$/.test(time)) return 'Enter a valid time (IST).';
  const recordedAt = Date.parse(`${date}T${time || '00:00'}+05:30`);
  if (!Number.isFinite(recordedAt)) return 'Enter a valid date and time (IST).';
  const recorded = factoryDateTime(recordedAt);
  if (recorded.date !== date || (time && recorded.time !== time)) return 'Enter a valid date and time (IST).';
  if (minDate && date < minDate) return 'The batch date must be on or after the campaign start date.';
  if (recordedAt > Date.now()) return 'The date and time cannot be in the future.';
  if (recordedAt > maxAt) return 'Enter a date and time at or before furnace shutdown.';
  return '';
}

export function operationRequestKey(operation) {
  return `${operation}:${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`}`;
}
