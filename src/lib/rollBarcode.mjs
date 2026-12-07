import JsBarcode from 'jsbarcode';

// Set C encodes pairs of digits, keeping a 16-digit ERP serial compact.
export function rollBarcodeModules(serialNo) {
  if (typeof serialNo !== 'string' || !/^[0-9]{16}$/.test(serialNo)) return '';
  const result = {};
  JsBarcode(result, serialNo, { format: 'CODE128C', displayValue: false });
  return result.encodings.map(encoding => encoding.data).join('');
}
