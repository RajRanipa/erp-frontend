import { axiosInstance } from '@/lib/axiosInstance';
import { shotDisplayName } from './mixing';

const mixingBatchesPath = '/api/manufacturing/mixing-batches';

export async function getMixingBatches(params, signal) {
  const response = await axiosInstance.get(mixingBatchesPath, { params, signal, skipGlobalLoading: true });
  return response.data;
}

export async function getMixingWarehouses(signal) {
  const { data } = await axiosInstance.get(`${mixingBatchesPath}/warehouses`, { signal, skipGlobalLoading: true });
  return Array.isArray(data) ? data : data?.warehouses || [];
}

export async function getDailyMixingReport(date, signal) {
  const response = await axiosInstance.get(`${mixingBatchesPath}/report`, {
    params: { date }, signal, skipGlobalLoading: true,
  });
  return response.data;
}

export async function getPendingMixingBatches(params, signal) {
  const response = await axiosInstance.get(`${mixingBatchesPath}/pending`, {
    params, signal, skipGlobalLoading: true,
  });
  return response.data;
}

export async function searchMixingItems(search, signal, grade) {
  const response = await axiosInstance.get(`${mixingBatchesPath}/items`, {
    params: { search, grade },
    signal,
    skipGlobalLoading: true,
  });
  return {
    data: (Array.isArray(response.data) ? response.data : []).map(item => ({
      ...item,
      baseUom: item.baseUom || item.uom,
      ...((item.type || item.familyId?.code) === 'SHORTS' ? {
        name: shotDisplayName(item.name),
        familyId: item.familyId ? { ...item.familyId, name: 'Shot' } : item.familyId,
      } : {}),
    })),
  };
}

export async function recordMixingBatch(batch, requestKey) {
  const response = await axiosInstance.post(mixingBatchesPath, batch, {
    headers: { 'Idempotency-Key': requestKey },
  });
  return response.data;
}

export async function recordFurnaceFeed(feed, requestKey) {
  const response = await axiosInstance.post(`${mixingBatchesPath}/feed`, feed, {
    headers: { 'Idempotency-Key': requestKey },
  });
  return response.data;
}

export async function getCampaignOverview(signal) {
  const response = await axiosInstance.get('/api/campaigns/overview', {
    signal,
    skipGlobalLoading: true,
  });
  return Array.isArray(response.data) ? response.data : [];
}

export async function getCampaign(campaignId, signal) {
  const response = await axiosInstance.get(`/api/campaigns/${campaignId}`, { signal, skipGlobalLoading: true });
  return response.data;
}

export async function getCampaignOperations(campaignId, signal) {
  const response = await axiosInstance.get(`/api/campaigns/${campaignId}/operations`, {
    signal,
    skipGlobalLoading: true,
  });
  return response.data;
}

export async function searchCampaignOperatorOutput(campaignId, { search, familyCode, grade }, signal) {
  const { data } = await axiosInstance.get(`/api/campaigns/${campaignId}/operations/items`, {
    params: { kind: 'OPERATOR_OUTPUT', search, familyCode, grade }, signal, skipGlobalLoading: true,
  });
  return Array.isArray(data) ? data : [];
}

export async function recordCampaignOutput(campaignId, output, key) {
  const { data } = await axiosInstance.post(`/api/campaigns/${campaignId}/operations/entries`, output, {
    headers: { 'Idempotency-Key': key },
  });
  return data;
}

export async function saveCampaignPlan(campaignId, plan) {
  const response = await axiosInstance.put(`/api/campaigns/${campaignId}/operations/plan`, plan);
  return response.data;
}

export async function searchCampaignTargetItems(campaignId, search, signal) {
  const response = await axiosInstance.get(`/api/campaigns/${campaignId}/operations/items`, {
    params: { kind: 'OUTPUT', search },
    signal,
    skipGlobalLoading: true,
  });
  const items = Array.isArray(response.data) ? response.data : [];
  return {
    data: items.map(item => ({
      ...item,
      baseUom: item.baseUom || item.uom,
      grade: item.attributes?.some(attribute => attribute.code === 'classification_temperature') ? null : item.grade,
    })),
  };
}

export async function reviewCampaignEntry(campaignId, entryId, action, reason) {
  const response = await axiosInstance.patch(
    `/api/campaigns/${campaignId}/operations/entries/${entryId}/${action}`,
    { reason },
  );
  return response.data;
}

export async function getCampaignProductionReport(campaignId, filters, signal) {
  const response = await axiosInstance.get(`/api/campaigns/${campaignId}/production-report`, {
    params: filters,
    signal,
    skipGlobalLoading: true,
  });
  return response.data;
}

export async function getCampaignProductionRecords(campaignId, filters, signal) {
  const response = await axiosInstance.get(`/api/campaigns/${campaignId}/production-records`, {
    params: filters,
    signal,
    skipGlobalLoading: true,
  });
  return response.data;
}

export async function getAllCampaignProductionRecords(campaignId, filters, signal) {
  const firstPage = await getCampaignProductionRecords(
    campaignId,
    { ...filters, page: 1, limit: 1000 },
    signal,
  );
  const pageCount = Number(firstPage?.pagination?.pages || 1);
  if (pageCount <= 1) return firstPage;

  const remainingPages = await Promise.all(
    Array.from({ length: pageCount - 1 }, (_, index) => (
      getCampaignProductionRecords(
        campaignId,
        { ...filters, page: index + 2, limit: 1000 },
        signal,
      )
    )),
  );
  const records = [
    ...(firstPage.records || []),
    ...remainingPages.flatMap(page => page.records || []),
  ];

  return {
    ...firstPage,
    records,
    pagination: {
      ...firstPage.pagination,
      page: 1,
      limit: records.length,
      pages: 1,
    },
  };
}

export async function deleteCampaign(campaignId) {
  return axiosInstance.delete(`/api/campaigns/${campaignId}`);
}
