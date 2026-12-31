'use client';

import { formatDisplayName } from '@/utils/displayName.mjs';

import { use, useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AdaptiveSelectInput from '@/Components/inputs/AdaptiveSelectInput';
import CustomInput from '@/Components/inputs/CustomInput';
import SubmitButton from '@/Components/buttons/SubmitButton';
import Loading from '@/Components/Loading';
import StatusNotice from '@/Components/StatusNotice';
import ProductionStatus from '@/Components/ProductionStatus';
import Table from '@/Components/layout/Table';
import { Toast } from '@/Components/toast';
import { axiosInstance } from '@/lib/axiosInstance';
import useAuthz from '@/hooks/useAuthz';

const requestKey = prefix =>
  `${prefix}:${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`}`;

export default function ProductionOrderDetailPage({ params, searchParams }) {
  const { can } = useAuthz();
  const canUpdate = can('production:update');
  const stage = use(searchParams).boardStage;
  const router = useRouter();
  const { id } = use(params);
  const [order, setOrder] = useState(null);
  const [busy, setBusy] = useState('');
  const [draw, setDraw] = useState({ quantity: '', lotNo: '' });
  const [stageQuantities, setStageQuantities] = useState({});
  const [draft, setDraft] = useState(null);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async () => {
    try {
      setLoadError('');
      const response = await axiosInstance.get(`/api/manufacturing/orders/${id}`, {
        params: { boardStage: stage || undefined },
      });
      setOrder(response.data);
    } catch (error) {
      setLoadError(error?.response?.data?.message || 'Unable to load Production Order');
    }
  }, [id, stage]);
  useEffect(() => { load(); }, [load]);

  const post = async (path, body, action) => {
    setBusy(action);
    try {
      const response = await axiosInstance.post(
        `/api/manufacturing/orders/${id}/${path}`,
        body,
        { headers: { 'Idempotency-Key': requestKey(action) } },
      );
      Toast.success(response?.api?.message || 'Production Order updated');
      setOrder(response.data);
      if (path === 'board/draw') setDraw({ quantity: '', lotNo: '' });
      setStageQuantities({});
    } catch (error) {
      Toast.error(error?.response?.data?.message || 'Unable to update Production Order');
    } finally {
      setBusy('');
    }
  };

  if (loadError) return <StatusNotice severity="error">{loadError}</StatusNotice>;
  if (!order) return <Loading variant="skeleton" className="h-64" />;
  const isBoardOrder = order.outputItemId?.familyId?.code === 'BOARD';
  const isModuleOrder = order.outputItemId?.familyId?.code === 'MODULE';
  const mayRelease = isBoardOrder ? can('board:plans:release') : canUpdate;
  const lotProcesses = { draw: [], dry: ['DRAWN', 'DRYING'], edge: ['DRIED_AWAITING_QC'], pack: ['EDGED'] };
  const visibleLots = (order.outputLotIds || []).filter(lot => !stage || lotProcesses[stage]?.includes(lot.processStatus));
  async function changeDraft(cancel) {
    setBusy('draft');
    try {
      const path = `/api/manufacturing/orders/${id}/board/plan`;
      if (cancel) {
        await axiosInstance.delete(path);
        router.push('/manufacturing/orders');
      } else {
        await axiosInstance.patch(path, { plannedQuantity: Number(draft.quantity), priority: Number(draft.priority) });
        setDraft(null);
        await load();
      }
      Toast.success(cancel ? 'Board draft cancelled' : 'Board draft updated');
    } catch (error) {
      Toast.error(error?.response?.data?.message || 'Unable to change this Board plan');
    } finally {
      setBusy('');
    }
  }
  let releaseLabel = 'Release & consume raw materials';
  if (isModuleOrder) releaseLabel = 'Release and issue Module materials';
  if (isBoardOrder) releaseLabel = 'Release order';

  const lotColumns = [
    { key: 'lotNo', header: 'Lot' },
    { key: 'processStatus', header: 'Process' },
    { key: 'qualityStatus', header: 'Quality' },
    { key: 'onHandQuantity', header: 'Quantity', align: 'right' },
    {
      key: 'action',
      header: 'Next action',
      render: lot => {
        const steps = {
          DRAWN: ['Start drying', 'advance', 'DRYING', 'board:drying:update'],
          DRYING: ['Drying complete', 'advance', 'DRIED_AWAITING_QC', 'board:drying:update'],
          DRIED_AWAITING_QC: ['Complete edging and sizing', 'advance', 'EDGED', 'board:edging:update'],
          EDGED: ['Pack', 'pack', undefined, 'board:packing:update'],
        };
        const step = steps[lot.processStatus];
        if (!step || !lot.onHandQuantity) return '—';
        const quantity = Number(stageQuantities[lot._id] ?? lot.onHandQuantity);
        const valid = Number.isInteger(quantity) && quantity > 0 && quantity <= lot.onHandQuantity;
        const [label, action, toProcessStatus, permission] = step;
        const canReject = ['EDGED', 'DRIED_AWAITING_QC'].includes(lot.processStatus) && can('board:quality:update');
        if (!can(permission) && !canReject) return 'View only';
        const key = `${action}-${lot._id}`;
        return <div className="flex flex-wrap items-end gap-2">
          <CustomInput label="Quantity" name={`quantity-${lot._id}`} type="number" min="1"
            max={lot.onHandQuantity} step="1" value={stageQuantities[lot._id] ?? lot.onHandQuantity}
            parent_className="mb-0 w-24"
            onChange={event => setStageQuantities(current => ({ ...current, [lot._id]: event.target.value }))} />
          {can(permission) && <SubmitButton type="button" label={label} loading={busy === key} disabled={!valid || Boolean(busy)}
            onClick={() => post(`board/${action}`, { lotId: lot._id, quantity, toProcessStatus }, key)} />}
          {canReject && (
            <button type="button" className="btn-border border-red-500/40 text-red-700 hover:bg-red-500/10 dark:text-red-300"
              disabled={!valid || Boolean(busy)} onClick={async event => {
              if (await Toast.promise(`Record ${quantity} rejected Boards?`, { focusTarget: event.currentTarget })) {
                post('board/inspect', { lotId: lot._id, rejectedQuantity: quantity }, `reject-${lot._id}`);
              }
            }}>Record rejects</button>
          )}
        </div>;
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold">{order.orderNo}</h1>
            <ProductionStatus status={order.status} />
          </div>
          <p className="mt-1 text-sm text-secondary-text">
            {order.outputItemId?.sku} · {formatDisplayName(order.outputItemId?.name)}
          </p>
          {(order.recipeRevision ?? order.recipeId?.revision) != null ? (
            <p className="mt-1 text-sm text-secondary-text">
              BOM revision {order.recipeRevision ?? order.recipeId?.revision}
            </p>
          ) : null}
        </div>
        {mayRelease && (!stage || stage === 'draw') && order.status === 'DRAFT' && (
          <SubmitButton
            type="button"
            label={releaseLabel}
            loading={busy === 'release'}
            onClick={() => post('release', {}, 'release')}
          />
        )}
      </div>
      {isBoardOrder && !stage && order.status === 'DRAFT' && (
        <div className="flex flex-wrap items-end gap-2">
          {can('board:plans:update') && (draft ? (
            <form className="flex flex-wrap items-end gap-2" onSubmit={event => { event.preventDefault(); changeDraft(false); }}>
              <CustomInput label="Planned quantity" name="plannedQuantity" type="number" min="1" step="1" required
                parent_className="mb-0 w-40" value={draft.quantity} onChange={event => setDraft({ ...draft, quantity: event.target.value })} />
              <AdaptiveSelectInput label="Priority" name="priority" parent_className="mb-0 w-40" value={draft.priority}
                options={[{ value: '1', label: 'First' }, { value: '2', label: 'Normal' }, { value: '3', label: 'Later' }]}
                onChange={event => setDraft({ ...draft, priority: event.target.value })} />
              <SubmitButton label="Save draft" loading={busy === 'draft'} />
              <button className="btn-border" type="button" onClick={() => setDraft(null)}>Close edit</button>
            </form>
          ) : <button className="btn-border" type="button" onClick={() => setDraft({
            quantity: order.plannedQuantity, priority: String(order.priority ?? 2),
          })}>Edit draft</button>)}
          {can('board:plans:delete') && <button className="btn-border text-red-600 dark:text-red-300" type="button"
            disabled={Boolean(busy)} onClick={async () => {
              if (await Toast.promise('Cancel this Board draft?')) changeDraft(true);
            }}>Cancel draft</button>}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ['Planned', `${order.plannedQuantity} ${order.outputUom}`],
          [isBoardOrder ? 'Actually drawn' : 'Actual output', `${order.actualOutputQuantity} ${order.outputUom}`],
          ['Rejected', `${order.rejectedQuantity} ${order.outputUom}`],
          isBoardOrder
            ? ['Packed', `${order.packedQuantity ?? 0} ${order.outputUom}`]
            : ['Material value', `₹${Number(order.materialValue || 0).toLocaleString('en-IN')}`],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-white-100 p-4">
            <div className="text-sm text-secondary-text">{label}</div>
            <div className="mt-2 text-xl font-semibold">{value}</div>
          </div>
        ))}
      </div>
      <section className="space-y-3">
        <h2 className="font-semibold">BOM quantities for this order</h2>
        <Table
          columns={[
            {
              key: 'item',
              header: 'Item',
              render: row => `${row.itemId?.sku || ''} · ${formatDisplayName(row.itemId?.name)}`,
            },
            { key: 'stage', header: 'Issue stage' },
            {
              key: 'plannedQuantity',
              header: 'Planned',
              align: 'right',
              render: row => `${row.plannedQuantity} ${row.uom}`,
            },
            {
              key: 'issuedQuantity',
              header: 'Issued',
              align: 'right',
              render: row => `${row.issuedQuantity} ${row.uom}`,
            },
          ]}
          data={order.materials || []}
          rowKey={row => String(row.itemId?._id || row.itemId)}
          pagination={false}
        />
      </section>
      {!!order.directStripLots?.length && (
        <section className="space-y-3">
          <h2 className="font-semibold">Direct Module Strip lots</h2>
          <Table columns={[
            { key: 'reference', header: 'Production reference' },
            { key: 'lot', header: 'Lot', render: row => row.outputInventoryLotId?.lotNo || '—' },
            { key: 'quantity', header: 'Strips', align: 'right' },
            { key: 'weight', header: 'Measured kg', align: 'right', render: row => row.weightKg },
            { key: 'remaining', header: 'Held quantity', align: 'right', render: row => row.outputInventoryLotId?.onHandQuantity ?? '—' },
          ]} data={order.directStripLots} rowKey={row => row._id} pagination={false} />
        </section>
      )}
      {isBoardOrder && (!stage || stage === 'draw') && can('board:drawing:update') && ['RELEASED', 'IN_PROGRESS'].includes(order.status)
        && order.actualOutputQuantity < order.plannedQuantity && (
        <form
          className="rounded-xl border border-white-100 p-4"
          onSubmit={event => {
            event.preventDefault();
            post('board/draw', {
              quantity: Number(draw.quantity),
              lotNo: draw.lotNo,
            }, 'draw');
          }}
        >
          <h2 className="mb-3 font-semibold">Record Board draw</h2>
          <div className="grid grid-cols-1 gap-x-4 md:grid-cols-3">
            <CustomInput
              label="Drawn quantity"
              name="drawQuantity"
              type="number"
              min="1"
              max={order.plannedQuantity - order.actualOutputQuantity}
              step="1"
              value={draw.quantity}
              onChange={event => setDraw(current => ({ ...current, quantity: event.target.value }))}
              required
            />
            <CustomInput
              label="Lot number"
              name="drawLotNo"
              value={draw.lotNo}
              placeholder="Defaults from Order"
              onChange={event => setDraw(current => ({ ...current, lotNo: event.target.value }))}
            />
          </div>
          <SubmitButton loading={busy === 'draw'} label="Post Drawn WIP" />
        </form>
      )}
      {isBoardOrder && visibleLots.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">Board WIP lots</h2>
          <Table
            columns={lotColumns}
            data={visibleLots}
            rowKey={row => row._id}
            pagination={false}
          />
        </section>
      )}
    </div>
  );
}
