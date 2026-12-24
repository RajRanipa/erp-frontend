const indiaDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function voucherToday(now = new Date()) {
  const { year, month, day } = Object.fromEntries(indiaDate.formatToParts(now).map(({ type, value }) => [type, value]));
  return `${year}-${month}-${day}`;
}

const accounts = {
  RECEIVABLES: 'Trade receivables',
  SALES: 'Sales',
  OUTPUT_CGST: 'Output CGST',
  OUTPUT_SGST: 'Output SGST',
  OUTPUT_UTGST: 'Output UTGST',
  OUTPUT_IGST: 'Output IGST',
  ROUND_OFF: 'Round off',
  CASH: 'Cash',
  BANK: 'Bank',
};

export const ledgerLabel = account => accounts[account] || account;

// Keep the tax breakup tied to the posted lines, including any paise rounding
// adjustments already applied to the original voucher or subsequent notes.
export function taxGroups(lines) {
  const groups = new Map();
  for (const line of lines) {
    const { hsn, gstRate } = line;
    const key = `${hsn}-${gstRate}`;
    if (!groups.has(key)) {
      groups.set(key, { key, hsn, gstRate, taxablePaise: 0, cgstPaise: 0, sgstPaise: 0, igstPaise: 0 });
    }
    const group = groups.get(key);
    for (const field of ['taxablePaise', 'cgstPaise', 'sgstPaise', 'igstPaise']) {
      group[field] += line[field];
    }
  }
  return [...groups.values()];
}

const smallNumbers = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
];
const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const units = [[10000000, 'crore'], [100000, 'lakh'], [1000, 'thousand'], [100, 'hundred']];

function words(value) {
  if (value < 20) return smallNumbers[value];
  if (value < 100) return tens[Math.floor(value / 10)] + (value % 10 ? ' ' + smallNumbers[value % 10] : '');
  const [factor, label] = units.find(([scale]) => value >= scale);
  return words(Math.floor(value / factor)) + ' ' + label + (value % factor ? ' ' + words(value % factor) : '');
}

export function amountInWords(totalPaise) {
  if (!Number.isSafeInteger(totalPaise) || totalPaise < 0) return '';
  const paise = totalPaise % 100;
  const rupees = (totalPaise - paise) / 100;
  return 'INR ' + words(rupees) + (paise ? ' and ' + words(paise) + (paise === 1 ? ' paisa' : ' paise') : '') + ' only';
}
