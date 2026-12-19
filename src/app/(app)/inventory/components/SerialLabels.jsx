'use client';

import { formatDateTime } from '@/utils/date.mjs';
import { formatDisplayName } from '@/utils/displayName.mjs';

import SerialBarcode from './SerialBarcode';

export default function SerialLabels({ serials = [], onClose }) {
  if (!serials.length) return null;
  return (
    <section className="space-y-4 rounded-xl border border-blue-500/40 bg-blue-500/5 p-5">
      <style jsx global>{`
        @media print {
          body * { visibility: hidden !important; }
          #serial-labels, #serial-labels * { visibility: visible !important; }
          #serial-labels { position: absolute; inset: 0; display: grid; grid-template-columns: repeat(2, 1fr); gap: 8mm; }
          .serial-label { break-inside: avoid; border: 1px solid #111 !important; color: #111 !important; background: #fff !important; }
          .serial-label .serial-barcode { width: 55mm; height: auto; }
        }
      `}</style>
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div>
          <h2 className="font-semibold">Serial labels are ready</h2>
          <p className="text-sm text-secondary-text">{serials.length} backend-generated serials were posted.</p>
        </div>
        <div className="flex gap-3">
          <button type="button" className="rounded-lg bg-blue-500 px-4 py-2 text-white" onClick={() => window.print()}>
            Print labels
          </button>
          <button type="button" className="px-3 py-2 text-secondary-text hover:underline" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
      <div id="serial-labels" className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {serials.map(serial => (
          <article key={serial.serialNo} className="serial-label flex flex-col gap-2 rounded-lg border border-white-100 bg-background p-4">
            {(serial.qualityStatus === 'REJECTED' || serial.lotId?.qualityStatus === 'REJECTED') && (
              <p className="rounded border border-red-600 px-2 py-1 text-center font-bold text-red-600 print:border-black print:text-black">
                NC / REJECTED
              </p>
            )}
            <div className="min-w-0 space-y-1 text-sm">
              <p className="font-semibold">{serial.traceSnapshot?.manufacturerName}</p>
              <p className="truncate">{formatDisplayName(serial.traceSnapshot?.productName)}</p>
              <p>SKU: {serial.traceSnapshot?.sku}</p>
              <p>Weight: {serial.catchQuantity ?? '—'} {serial.catchUom || ''}</p>
              <p>Made: {formatDateTime(serial.manufacturedAt, 'Not recorded')}</p>
            </div>
            <SerialBarcode serialNo={serial.serialNo} />
            <p className="font-mono text-base font-bold tracking-wider">{serial.serialNo}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
