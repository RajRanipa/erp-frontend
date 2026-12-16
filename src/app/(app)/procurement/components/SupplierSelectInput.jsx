'use client';

import { useEffect, useState } from 'react';
import AdaptiveSelectInput from '@/Components/inputs/AdaptiveSelectInput';
import { getApiErrorMessage } from '@/lib/axiosInstance';
import { procurementApi } from '../lib/procurementApi';
import { inputClass } from './ProcurementUI';

function supplierOption(supplier) {
  return {
    value: String(supplier._id),
    label: supplier.name || supplier.legalName || 'Unnamed supplier',
    supplier,
  };
}

function renderSupplier({ label, supplier }) {
  const taxId = supplier.taxProfile?.taxId;
  const details = [supplier.code, taxId ? `Tax ID ${taxId}` : ''].filter(Boolean).join(' · ');
  return (
    <div>
      <div>{label}</div>
      {details && <div className="mt-0.5 text-xs font-normal text-secondary-text">{details}</div>}
    </div>
  );
}

export default function SupplierSelectInput({ supplier, onSupplierChange, disabled }) {
  const [search, setSearch] = useState(null);
  const [result, setResult] = useState(null);
  const current = result?.search === search ? result : null;
  const selectedId = supplier?._id ? String(supplier._id) : '';

  useEffect(() => {
    if (search === null) return;
    const controller = new AbortController();
    const timeout = setTimeout(async () => {
      try {
        const { data } = await procurementApi.lookup('suppliers', { q: search.query, limit: 35 }, {
          signal: controller.signal,
          skipGlobalLoading: true,
        });
        if (!controller.signal.aborted) setResult({ search, suppliers: Array.isArray(data) ? data : [] });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ search, error: getApiErrorMessage(error, 'Unable to load suppliers.') });
      }
    }, search.query ? 250 : 0);
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [search]);

  const options = (current?.suppliers || []).map(supplierOption);
  if (selectedId && !options.some(option => option.value === selectedId)) {
    options.push({ ...supplierOption(supplier), selectedOnly: true });
  }

  return (
    <AdaptiveSelectInput
      force explicitSelection remoteSearch required
      label="Supplier"
      name="supplierId"
      value={selectedId}
      disabled={disabled}
      placeholder="Search company name or code"
      className={`${inputClass} pr-9`}
      parent_className="mb-0"
      options={options}
      renderOption={renderSupplier}
      searching={search !== null && current === null}
      emptyMessage={current?.error ? <span className="text-error">{current.error}</span> : 'No matching suppliers'}
      onSearch={text => setSearch({ query: text.trim().slice(0, 100) })}
      onChange={event => onSupplierChange(options.find(option => option.value === event.target.value)?.supplier || null)}
    />
  );
}
