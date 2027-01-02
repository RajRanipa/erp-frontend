import { validStockQuantity, wholeStockQuantity } from './inventoryDisplay.js';

export function hasDispatchBalances(order) {
  return Boolean(order?.lines?.length) && order.lines.every(line =>
    ['assignedQuantity', 'dispatchedQuantity', 'remainingQuantity', 'assignableQuantity']
      .every(key => Number.isFinite(line[key]) && line[key] >= 0));
}

export function truckLines(order, quantities) {
  if (!hasDispatchBalances(order)) throw new Error('Refresh the order to load its dispatch balances.');
  const lines = [];
  order.lines.forEach((line, lineIndex) => {
    const raw = String(quantities[lineIndex] ?? '').trim();
    const quantity = Number(raw);
    if (!raw || quantity === 0) return;
    const label = line.name || line.sku || `Line ${lineIndex + 1}`;
    if (!validStockQuantity(quantity, line) || Number(quantity.toFixed(6)) !== quantity) {
      throw new Error(`${label}: enter a positive ${wholeStockQuantity(line) ? 'whole quantity' : 'quantity with up to 6 decimal places'}.`);
    }
    if (quantity > line.assignableQuantity) {
      throw new Error(`${label}: only ${line.assignableQuantity} ${line.baseUom} remain unassigned. Review the truck quantity.`);
    }
    lines.push({ lineIndex, quantity });
  });
  if (!lines.length) throw new Error('Enter a quantity for at least one product on this truck.');
  return lines;
}
