import ItemSpecifications from '@/Components/Items/ItemSpecifications';

const IST_TIMEZONE = 'Asia/Kolkata';
const INDIA_DATE_PARTS_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: IST_TIMEZONE,
});

export function formatWeight(value, digits = 2) {
  return `${Number(value || 0).toLocaleString('en-IN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })} kg`;
}

export function todayInIndia() {
  const parts = INDIA_DATE_PARTS_FORMATTER.formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function specificationText(record) {
  return <ItemSpecifications item={record} includeExtras={false} empty="—" />;
}
