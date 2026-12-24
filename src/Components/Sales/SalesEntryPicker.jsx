'use client';

import { useEffect, useState } from 'react';
import useSWR from 'swr';
import AdaptiveSelectInput from '@/Components/inputs/AdaptiveSelectInput';
import { useUser } from '@/context/UserContext';
import { apiClient, getApiErrorMessage } from '@/lib/axiosInstance';

const api = '/api/sales';
const read = async ([url]) => (await apiClient.get(url)).data;

export default function SalesEntryPicker({ dispatch = false, customerId, selected, onSelect }) {
  const { userId, companyId } = useUser();
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearch(text), 220);
    return () => clearTimeout(timer);
  }, [text]);
  const { data, isLoading, error } = useSWR([`${api}/entry?search=${encodeURIComponent(search)}`, companyId, userId], read,
    { shouldRetryOnError: false });
  const rows = new Map((data?.[dispatch ? 'dispatches' : 'customers'] || [])
    .filter(row => !customerId || row.customerId === customerId)
    .map(row => [row._id, row]));
  const selectedOnly = selected && !rows.has(selected._id);
  if (selectedOnly) rows.set(selected._id, selected);
  const options = [...rows.values()].map(row => ({
    value: row._id, selectedOnly: selectedOnly && row._id === selected._id,
    label: (dispatch ? [row.reference, row.customerName, row.salesOrderNumber, row.vehicleNo] : [row.name, row.gstin || 'Unregistered'])
      .filter(Boolean).join(' · '),
  }));
  return <AdaptiveSelectInput force explicitSelection remoteSearch required options={options}
    name={dispatch ? 'dispatchId' : 'customerId'} label={dispatch ? 'Completed dispatch' : 'Bill to'}
    placeholder={dispatch ? 'Search dispatch or customer' : 'Search customer name'}
    value={selected?._id || ''} searching={text !== search || isLoading}
    emptyMessage={error ? getApiErrorMessage(error) : customerId ? 'No unbilled matches. Try a dispatch reference.' : dispatch ? 'No unbilled dispatches found' : 'No customers found'}
    onSearch={value => setText(value.trim().slice(0, 100))}
    onChange={event => onSelect(rows.get(event.target.value) || null)} />;
}
