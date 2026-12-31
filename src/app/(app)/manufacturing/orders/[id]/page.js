'use client';

import { formatDisplayName } from '@/utils/displayName.mjs';

import { use, useCallback, useEffect, useState } from 'react';
import CustomInput from '@/Components/inputs/CustomInput';
import SubmitButton from '@/Components/buttons/SubmitButton';
import Loading from '@/Components/Loading';
import Table from '@/Components/layout/Table';
import { Toast } from '@/Components/toast';
import { axiosInstance } from '@/lib/axiosInstance';
import useAuthz from '@/hooks/useAuthz';

const requestKey = prefix =>
  `${prefix}:${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`}`;

export default function ProductionOrderDetailPage({ params }) {
  const { can } = useAuthz();
  const canUpdate = can('production:update');
  const { id } = use(params);
  const [order, setOrder] = useState(null);
  const [busy, setBusy] = useState('');
  const [draw, setDraw] = useState({ quantity: '', lotNo: '' });
  const [stageQuantities, setStageQuantities] = useState({});

  const load = useCallback(async () => {
    try {
      const response = await axiosInstance.get(`/api/manufacturing/orders/${id}`);
      setOrder(response.data);
    } catch (error) {
      Toast.error(error?.response?.data?.message || 'Unable to load Production Order');
    }
  }, [id]);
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

  if (!order) return <Loading variant="skeleton" className="h-64" />;
  const isBoardOrder = order.outputItemId?.familyId?.code === 'BOARD';
  const isModuleOrder = order.outputItemId?.familyId?.code === 'MODULE';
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
        if (!canUpdate) return 'View only';
        const steps = {
          DRAWN: ['Start drying', 'advance', 'DRYING'],
          DRYING: ['Drying complete', 'advance', 'DRIED_AWAITING_QC'],
          DRIED_AWAITING_QC: ['Complete edging and sizing', 'advance', 'EDGED'],
          EDGED: ['Pack', 'pack'],
        };
        const step = steps[lot.processStatus];
        if (!step || !lot.onHandQuantity) return '—';
        const quantity = Number(stageQuantities[lot._id] ?? lot.onHandQuantity);
        const valid = Number.isInteger(quantity) && quantity > 0 && quantity <= lot.onHandQuantity;
        const [label, action, toProcessStatus] = step;
        const key = `${action}-${lot._id}`;
        return <div className="flex flex-wrap items-end gap-2">
          <CustomInput label="Quantity" name={`quantity-${lot._id}`} type="number" min="1"
            max={lot.onHandQuantity} step="1" value={stageQuantities[lot._id] ?? lot.onHandQuantity}
            parent_className="mb-0 w-24"
            onChange={event => setStageQuantities(current => ({ ...current, [lot._id]: event.target.value }))} />
          <SubmitButton type="button" label={label} loading={busy === key} disabled={!valid || Boolean(busy)}
            onClick={() => post(`board/${action}`, { lotId: lot._id, quantity, toProcessStatus }, key)} />
          {['EDGED', 'DRIED_AWAITING_QC'].includes(lot.processStatus) && (
            <button type="button" className="btn-border" disabled={!valid || Boolean(busy)} onClick={async event => {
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
          <h1 className="text-xl font-semibold">{order.orderNo}</h1>
          <p className="mt-1 text-sm text-secondary-text">
            {order.outputItemId?.sku} · {formatDisplayName(order.outputItemId?.name)} · {order.status}
          </p>
          {(order.recipeRevision ?? order.recipeId?.revision) != null ? (
            <p className="mt-1 text-sm text-secondary-text">
              BOM revision {order.recipeRevision ?? order.recipeId?.revision}
            </p>
          ) : null}
        </div>
        {canUpdate && order.status === 'DRAFT' && (
          <SubmitButton
            type="button"
            label={releaseLabel}
            loading={busy === 'release'}
            onClick={() => post('release', {}, 'release')}
          />
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ['Planned', `${order.plannedQuantity} ${order.outputUom}`],
          ['Actual output', `${order.actualOutputQuantity} ${order.outputUom}`],
          ['Rejected', `${order.rejectedQuantity} ${order.outputUom}`],
          ['Material value', `₹${Number(order.materialValue || 0).toLocaleString('en-IN')}`],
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
      {isBoardOrder && canUpdate && ['RELEASED', 'IN_PROGRESS'].includes(order.status)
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
      {isBoardOrder && (order.outputLotIds || []).length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">Board WIP lots</h2>
          <Table
            columns={lotColumns}
            data={order.outputLotIds}
            rowKey={row => row._id}
            pagination={false}
          />
        </section>
      )}
    </div>
  );
}
