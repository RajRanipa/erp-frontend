'use client';

import { formatDate, formatDateTime } from '@/utils/date.mjs';
import { formatDisplayName } from '@/utils/displayName.mjs';

import { useEffect, useState } from 'react';
import { axiosInstance, getApiErrorMessage } from '@/lib/axiosInstance';
import ItemSpecifications from '@/Components/Items/ItemSpecifications';
import { isCoreSpecification } from '@/utils/itemSpecifications.mjs';
import SerialBarcode from '../../components/SerialBarcode';

const specificationValue = specification => {
  const rawValue = String(specification?.value ?? '').trim();
  const value = formatDate(rawValue, rawValue);
  const unit = String(specification?.unit ?? '').trim();
  if (!unit) return value;
  const comparable = input => input.toLocaleLowerCase().replace(/\s+/g, '');
  return comparable(value).endsWith(comparable(unit)) ? value : `${value} ${unit}`;
};

export default function InventorySerialDetailsPage({ params }) {
  const [serialNo, setSerialNo] = useState('');
  const [trace, setTrace] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setTrace(null);
    Promise.resolve(params).then(value => {
      if (!active) return;
      const serial = String(value?.serialNo || '');
      setSerialNo(serial);
      axiosInstance.get(`/api/inventory/serials/${encodeURIComponent(serial)}`)
        .then(({ data }) => {
          if (!active) return;
          setTrace(data);
        })
        .catch(requestError => {
          if (active) setError(getApiErrorMessage(requestError, 'Unable to look up this serial'));
        })
        .finally(() => { if (active) setLoading(false); });
    });
    return () => { active = false; };
  }, [params]);

  const attributes = (trace?.product?.specifications || []).filter(specification => !isCoreSpecification(specification.code));
  return (
    <main className="flex max-h-screen justify-center overflow-hidden bg-secondary px-4 py-10 text-primary-text">
      <div className="flex max-w-3xl flex-1 flex-col overflow-hidden rounded-3xl border border-color-200 bg-most shadow-xl">
        <header className="bg-slate-950 px-6 py-8 text-white md:px-10">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-emerald-400">Internal inventory</p>
          <h1 className="mt-3 text-2xl font-semibold">Serial details</h1>
          <p className="mt-2 font-mono text-lg tracking-widest text-slate-300">{serialNo}</p>
        </header>
        {loading && <div className="p-10 text-center text-secondary-text">Verifying serial…</div>}
        {!loading && error && (
          <div className="p-10 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-red-100 text-2xl text-red-600">×</div>
            <h2 className="mt-4 text-xl font-semibold">Serial not verified</h2>
            <p className="mt-2 text-secondary-text">{error}</p>
          </div>
        )}
        {!loading && trace && (
          <div className="p-3 md:p-5 overflow-auto flex-1 max-h-full">
            <div className='gap-3 p-3 md:p-5'>
            <div className='flex flex-col gap-3'>
              <div className="flex flex-col justify-between gap-5 md:flex-row">
                <div>
                  <div className="inline-flex items-center gap-2 rounded-full bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-800">
                    <span>✓</span> Authentic serial
                  </div>
                  <h2 className="mt-4 text-2xl font-semibold">{formatDisplayName(trace.product?.name)}</h2>
                  <p className="mt-1 text-secondary-text">SKU {trace.product?.sku}</p>
                </div>
                <SerialBarcode serialNo={trace.serialNo} />
              </div>
              <span className="w-full border-t border-color-200"></span>
              <dl className="grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-2">
                {[
                  ['Manufacturer', trace.manufacturerName],
                  ['Campaign', trace.campaignName || 'Not recorded'],
                  ['Production lot', trace.lotNo],
                  ['Manufactured at', formatDateTime(trace.manufacturedAt, 'Not recorded')],
                  ['Weight', trace.weight == null ? 'Not recorded' : `${trace.weight} ${trace.weightUom || ''}`],
                  ['Quality', trace.qualityStatus],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs font-semibold uppercase tracking-wider text-secondary-text">{label}</dt>
                    <dd className="mt-1 text-base font-medium">{value}</dd>
                  </div>
                ))}
              </dl>
              <section>
                <h3 className="text-sm font-semibold uppercase tracking-wider text-secondary-text">Product specification</h3>
                <ItemSpecifications item={trace.product} className="mt-3" includeExtras={false} />
                {attributes.length > 0 && <div className="mt-3 overflow-hidden rounded-xl border border-color-200">
                  {attributes.map((specification, index) => (
                    <div key={specification.code} className={`flex justify-between gap-4 px-4 py-3 ${index ? 'border-t border-color-200' : ''}`}>
                      <span className="text-secondary-text">{specification.label}</span>
                      <span className="text-right font-medium">{specificationValue(specification)}</span>
                    </div>
                  ))}
                </div>}
              </section>
            </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
