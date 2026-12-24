'use client';
import useAuthz from '@/hooks/useAuthz';

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
export const money = paise => rupees.format((paise ?? 0) / 100);
export const kindLabels = {
  INVOICE: 'Sales invoice', RECEIPT: 'Receipt', CREDIT_NOTE: 'Credit note',
  DEBIT_NOTE: 'Debit note', REFUND: 'Refund', REVERSAL: 'Reversal',
};
export function useSalesAccess() {
  const { can } = useAuthz();
  const canPost = can('sales:post');
  const canReverse = can('sales:reverse');
  return { canRead: can('sales:read') || canPost || canReverse || can('sales:gst') || can('sales:close'),
    canPost, canReverse, canSubmit: can('sales:gst'), canClose: can('sales:close') };
}

// Domestic GST state codes from https://docs.ewaybillgst.gov.in/apidocs/state-code.html.
export const gstStates = {
  '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
  '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh',
  '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur',
  '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal',
  '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh',
  '24': 'Gujarat', '26': 'Dadra and Nagar Haveli and Daman and Diu', '27': 'Maharashtra',
  '29': 'Karnataka', '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu',
  '34': 'Puducherry', '35': 'Andaman and Nicobar Islands', '36': 'Telangana',
  '37': 'Andhra Pradesh', '38': 'Ladakh', '97': 'Other territory',
};
