'use client';

import StatusNotice from '@/Components/StatusNotice';
import { formatDisplayName } from '@/utils/displayName.mjs';
import AdaptiveSelectInput from '@/Components/inputs/AdaptiveSelectInput';
import ItemSelectInput, { ItemSpecifications } from '@/Components/inputs/ItemSelectInput';

import { useCallback, useEffect, useRef, useState } from 'react';
import CustomInput from '@/Components/inputs/CustomInput';
import AddButton from '@/Components/buttons/AddButton';
import SubmitButton from '@/Components/buttons/SubmitButton';
import Table from '@/Components/layout/Table';
import { Toast } from '@/Components/toast';
import { axiosInstance } from '@/lib/axiosInstance';
import useAuthz from '@/hooks/useAuthz';
import DeleteButton from '@/Components/buttons/DeleteButton';

const MIN_COMPONENT_QUANTITY = 0.000001;
const BOM_OUTPUT_STATUSES = ['approved', 'active', 'blocked'];
const COMPONENT_STAGES = [
  { value: 'RELEASE', label: 'Batch release' },
  { value: 'PACKING', label: 'Packing' },
];
const searchBomItems = kind => ({ search, searchMode, limit }, signal) => axiosInstance.get(
  '/api/manufacturing/boms/item-options', { params: { kind, search, searchMode, limit }, signal },
);
const searchOutputs = searchBomItems('output');
const searchComponents = searchBomItems('component');

const emptyComponent = (key = 0) => ({
  key,
  itemId: '',
  quantity: '',
  scrapPercent: 0,
  stage: 'RELEASE',
});

const makeForm = (item, revision) => ({
  outputItemId: String(item?._id ?? ''),
  basisQuantity: revision?.basisQuantity ?? 1,
  expectedYieldPercent: revision?.expectedYieldPercent ?? 100,
  components: revision?.components?.length ? revision.components.map((component, key) => ({
    key,
    item: component.itemId,
    itemId: String(component.itemId?._id ?? component.itemId ?? ''),
    quantity: component.quantity,
    scrapPercent: component.scrapPercent ?? 0,
    stage: component.stage,
    issueMethod: component.issueMethod,
  })) : [emptyComponent()],
});

function RevisionSummary({ revision }) {
  if (!revision) return '—';
  return (
    <details open>
      <summary className="cursor-pointer">Revision {revision.revision} · {revision.basisQuantity} {revision.outputUom}</summary>
      <ul className="mt-2 space-y-1 text-sm text-secondary-text">
        {revision.components.map(component => (
          <li key={component._id || component.itemId?._id}>
            {component.quantity} {component.uom || component.itemId?.baseUom} · {component.itemId?.name} {component.itemId?.sku} · {component.stage === 'PACKING' ? 'Packing' : 'Batch release'}
          </li>
        ))}
      </ul>
    </details>
  );
}

function componentError(row) {
  if (!row.itemId) return 'Select a material or packing item.';
  const quantity = Number(row.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0) return 'Enter a quantity greater than zero.';
  if (quantity < MIN_COMPONENT_QUANTITY) return 'Enter a quantity of at least 0.000001.';
  if (!COMPONENT_STAGES.some(stage => stage.value === row.stage)) {
    return 'Choose when the item is deducted from stock.';
  }
  const scrap = Number(row.scrapPercent);
  if (!Number.isFinite(scrap) || scrap < 0 || scrap > 100) {
    return 'Enter a scrap allowance between 0 and 100%.';
  }
  return '';
}

export default function ItemBoms({ item = null }) {
  const { can } = useAuthz();
  const canRead = can('bom:read');
  const canCreate = can('bom:create');
  const canUpdate = can('bom:update');
  const canActivate = can('bom:activate');
  const canDelete = can('bom:delete');
  const editableOutput = !item || BOM_OUTPUT_STATUSES.includes(item.status);
  const [boms, setBoms] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [outputItem, setOutputItem] = useState(null);
  const [saving, setSaving] = useState(false);
  const [pendingAction, setPendingAction] = useState(null);
  const [editor, setEditor] = useState(null);
  const nextComponentKey = useRef(1);
  const [form, setForm] = useState(() => makeForm());
  const draft = editor?.draft;
  const canSave = draft ? canUpdate : canCreate;
  const selectedOutput = form.outputItemId === String(outputItem?._id) ? outputItem : null;
  const outputFamily = selectedOutput?.familyId?.code || editor?.outputFamilyCode;
  const incompleteRowIndex = form.components.findIndex(row => componentError(row));
  const incompleteMessage = incompleteRowIndex < 0 ? ''
    : `Component ${incompleteRowIndex + 1}. ${componentError(form.components[incompleteRowIndex])}`;

  const load = useCallback(async () => {
    if (!canRead) return;
    setLoading(true);
    setLoadError('');
    try {
      const response = await axiosInstance.get('/api/manufacturing/boms', {
        params: item ? { outputItemId: item._id } : undefined,
      });
      setBoms(response.data || []);
    } catch (error) {
      setLoadError(error?.response?.data?.message || 'Unable to load BOMs');
    } finally {
      setLoading(false);
    }
  }, [item, canRead]);
  useEffect(() => { load(); }, [load]);

  const set = (field, value) => setForm(current => ({ ...current, [field]: value }));
  const openForm = (bom = null) => {
    const output = bom?.outputItemId || item;
    const form = makeForm(output, bom?.draft || bom?.active);
    nextComponentKey.current = form.components.length;
    setOutputItem(output);
    setForm(form);
    setEditor(bom || {});
  };
  const updateComponent = (key, patch) =>
    setForm(current => ({
      ...current,
      components: current.components.map(row =>
        row.key === key ? { ...row, ...patch } : row
      ),
    }));
  const addComponent = () => {
    if (saving || incompleteMessage) return;
    const row = emptyComponent(nextComponentKey.current++);
    setForm(current => current.components.some(component => componentError(component))
      ? current
      : { ...current, components: [...current.components, row] });
  };
  const removeComponent = key => setForm(current => ({
    ...current,
    components: current.components.filter(row => row.key !== key),
  }));
  const submit = async event => {
    event.preventDefault();
    if (!editor || !canSave || saving || !form.outputItemId || !form.components.length) return;
    if (incompleteMessage) {
      Toast.error(incompleteMessage);
      return;
    }
    setSaving(true);
    try {
      const payload = {
        outputItemId: form.outputItemId,
        basisQuantity: form.basisQuantity,
        expectedYieldPercent: form.expectedYieldPercent,
        components: form.components.map(({ itemId, quantity, scrapPercent, stage, issueMethod }) => ({
          itemId, quantity, scrapPercent, stage, issueMethod,
        })),
      };
      const response = draft
        ? await axiosInstance.patch(`/api/manufacturing/boms/${draft._id}`, payload)
        : await axiosInstance.post('/api/manufacturing/boms', { ...payload, bomId: editor._id });
      Toast.success(response?.api?.message || 'Draft BOM saved');
      await load();
      setEditor(null);
    } catch (error) {
      Toast.error(error?.response?.data?.message || 'Unable to save BOM');
    } finally {
      setSaving(false);
    }
  };
  const changeDraft = async (row, action, trigger) => {
    if (pendingAction) return;
    const removing = action === 'delete';
    if (removing) {
      const confirmed = await Toast.promise(`Delete draft revision ${row.draft.revision} for ${row.outputItemId.sku}?`, {
        cancelText: 'Cancel', confirmText: 'Delete draft', focusTarget: trigger,
      });
      if (!confirmed) return;
    }
    const id = row.draft._id;
    setPendingAction({ id, action });
    try {
      const url = `/api/manufacturing/boms/${id}`;
      const response = removing ? await axiosInstance.delete(url) : await axiosInstance.patch(`${url}/activate`);
      Toast.success(response?.api?.message || (removing ? 'Draft BOM deleted' : 'BOM activated'));
      await load();
    } catch (error) {
      Toast.error(error?.response?.data?.message || `Unable to ${action} BOM`);
    } finally {
      setPendingAction(null);
    }
  };

  const columns = [
    {
      key: 'output',
      header: 'Output Item',
      render: ({ outputItemId: item, active, draft, revisions }) => {
        const history = revisions?.filter(revision => revision._id !== active?._id && revision._id !== draft?._id);
        return (
          <div>
            <div>{formatDisplayName(item?.name) || item?.sku || 'Item unavailable'}</div>
            <ItemSpecifications item={item} />
            {item?.sku && <div className="text-xs text-secondary-text">{item.sku}</div>}
            {history?.length > 0 && (
              <details className="mt-2 text-sm text-secondary-text">
                <summary className="cursor-pointer">Revision history</summary>
                <ul className="mt-1 pl-4">
                  {history.map(revision => (
                    <li key={revision._id}>Revision {revision.revision} · {formatDisplayName(revision.status?.toLowerCase())}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        );
      },
    },
    {
      key: 'active',
      header: 'Active revision',
      render: ({ active }) => <RevisionSummary revision={active} />,
    },
    {
      key: 'draft',
      header: 'Draft revision',
      render: ({ draft }) => <RevisionSummary revision={draft} />,
    },
    {
      key: 'action',
      header: 'Action',
      hidden: !(canCreate || canUpdate || canActivate || canDelete),
      render: row => BOM_OUTPUT_STATUSES.includes((item || row.outputItemId)?.status) && (
        <div className="flex flex-wrap gap-2">
          {row.outputItemId?._id && (row.draft ? canUpdate : canCreate) && (
            <button type="button" className="btn-border" disabled={Boolean(pendingAction)} onClick={() => openForm(row)}>
              {row.draft ? 'Edit draft' : 'New revision'}
            </button>
          )}
          {row.draft && canActivate && (
            <button type="button" className="btn-border" disabled={Boolean(pendingAction)} onClick={() => changeDraft(row, 'activate')}>
              {pendingAction?.id === row.draft._id && pendingAction.action === 'activate' ? 'Activating…' : 'Activate draft'}
            </button>
          )}
          {row.draft && canDelete && (
            <button type="button" className="btn-danger" disabled={Boolean(pendingAction)} onClick={event => changeDraft(row, 'delete', event.currentTarget)}>
              {pendingAction?.id === row.draft._id && pendingAction.action === 'delete' ? 'Deleting…' : 'Delete draft'}
            </button>
          )}
        </div>
      ),
    },
  ];

  if (!canRead) return <StatusNotice severity="error">You need permission to view bills of materials.</StatusNotice>;
  return (
    <div className="space-y-6 flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Bills of Materials (BOMs)</h1>
          <p className="mt-1 max-w-2xl text-sm text-secondary-text">
            Set the materials and base packaging consumed for each output quantity.
          </p>
        </div>
        {!loadError && editableOutput && canCreate && !editor && (!item || !boms.length) ? (
          <button type="button" className="btn-primary" disabled={loading || Boolean(pendingAction)} onClick={() => openForm()}>New BOM</button>
        ) : null}
      </div>
      {loadError && <StatusNotice severity="error">{loadError} <button type="button" className="ml-2 underline" onClick={load}>Retry</button></StatusNotice>}
      {item && item.status !== 'archived' && !loading && !loadError && !editor && !boms.some(group => group.active) && (
        <StatusNotice>{editableOutput ? 'This item has no active BOM.' : 'This item needs approval before BOM setup.'}</StatusNotice>
      )}
      {canSave && editor && (
      <form onSubmit={submit} className="space-y-5 rounded-xl border border-white-100 p-5 flex flex-col gap-3">
        <h2 className="font-semibold">
          {draft ? `Edit draft · Revision ${draft.revision}` : editor._id ? 'New BOM revision' : 'New BOM'}
        </h2>
        <div className="grid grid-cols-1 gap-x-4 md:grid-cols-3">
          <ItemSelectInput
            label="Output Item"
            name="outputItemId"
            placeholder="Search manufacturable items"
            value={form.outputItemId}
            onChange={event => set('outputItemId', event.target.value)}
            searchItems={searchOutputs}
            onItemChange={setOutputItem}
            selectedItem={selectedOutput}
            disabled={Boolean(item || editor._id)}
            excludedItemIds={boms.map(row => row.outputItemId?._id).filter(Boolean)}
            required
          />
          <CustomInput
            label="Output Basis Quantity"
            name="basisQuantity"
            type="number"
            min="0.000001"
            step="any"
            value={form.basisQuantity}
            onChange={event => set('basisQuantity', event.target.value)}
            required
          />
          <CustomInput
            label="Expected Yield %"
            name="expectedYieldPercent"
            type="number"
            min="0.01"
            max="100"
            step="any"
            value={form.expectedYieldPercent}
            onChange={event => set('expectedYieldPercent', event.target.value)}
            required
          />
        </div>
        <div className="space-y-3 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-medium">Material components</h3>
          </div>
          {outputFamily === 'BLANKET' && (
            <p className="rounded-lg border border-blue-500/30 bg-blue-500/5 p-3 text-sm text-secondary-text">
              Blanket BOMs must include exactly one Plastic Bag per output roll. Select the
              PLASTIC_BAG Item, set “Consume at” to Packing, and make its quantity equal to the
              output basis quantity. Accepted PLC rolls will consume this material automatically.
            </p>
          )}
          {outputFamily === 'BOARD' && (
            <p className="rounded-lg border border-blue-500/30 bg-blue-500/5 p-3 text-sm text-secondary-text">
              Add a plastic bag and a corrugated box. Set “Consume at” to Packing for both.
              Raw materials are optional and can be added in a later revision.
            </p>
          )}
          {!form.components.length ? (
            <p className="rounded-lg border border-white-100 p-3 text-sm text-secondary-text">
              Add at least one material or packing item.
            </p>
          ) : null}
          {form.components.map((row, index) => (
            <div key={row.key} className="grid items-start gap-3 rounded-lg border border-white-100 p-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.8fr)_auto] pb-7">
              <ItemSelectInput
                label="Item"
                name={`component-${row.key}`}
                placeholder="Search consumable materials"
                value={row.itemId}
                selectedItem={row.item}
                onItemChange={item => updateComponent(row.key, { item, itemId: String(item?._id ?? '') })}
                searchItems={searchComponents}
                parent_className="mb-0 min-w-0"
                className="min-w-0 pr-9"
                required
              />
              <CustomInput
                label="Quantity per basis"
                name={`componentQty-${row.key}`}
                type="number"
                min={MIN_COMPONENT_QUANTITY}
                step="any"
                value={row.quantity}
                onChange={event => updateComponent(row.key, { quantity: event.target.value })}
                parent_className="mb-0"
                inlineError
                required
              />
              <AdaptiveSelectInput
                label="Consume at"
                name={`componentStage-${row.key}`}
                value={row.stage}
                onChange={event => updateComponent(row.key, { stage: event.target.value })}
                options={COMPONENT_STAGES}
                parent_className="mb-0"
                required
              />
              <CustomInput
                label="Scrap allowance %"
                name={`componentScrap-${row.key}`}
                type="number"
                min="0"
                max="100"
                step="any"
                value={row.scrapPercent}
                onChange={event => updateComponent(row.key, { scrapPercent: event.target.value })}
                parent_className="mb-0"
              />
              <DeleteButton
                className="justify-self-end sm:col-span-2 lg:col-span-1 lg:mt-6"
                itemName={`component ${index + 1}`}
                disabled={saving}
                onClick={() => removeComponent(row.key)}
              />
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AddButton title="Add component" size="sm" disabled={saving || Boolean(incompleteMessage)} onClick={addComponent} />
          <p role="status" className="text-sm text-secondary-text">{incompleteMessage}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <SubmitButton loading={saving} disabled={!form.outputItemId || !form.components.length || Boolean(incompleteMessage)} label={draft ? 'Save draft' : 'Create draft BOM'} />
          <button type="button" className="btn-border" disabled={saving} onClick={() => setEditor(null)}>Close form</button>
        </div>
      </form>
      )}
      {!editor && !loadError && <Table
        columns={columns}
        data={boms}
        rowKey={row => row._id}
        loading={loading}
        sortable={false}
        pageSize={25}
        emptyMessage="No BOMs have been configured."
      />}
    </div>
  );
}
