import { boardPlanReads, boardWorkReads } from './boardPermissions.mjs';

// Follow only internal return paths. Middleware will check the destination's permissions.
export function loginDestination(next, origin) {
  if (!next?.startsWith('/') || next.startsWith('//') || next.includes('\\')) return null;
  const url = new URL(next, origin);
  if (url.origin !== origin || url.pathname.startsWith('//') ||
      ['/login', '/signup'].includes(url.pathname)) return null;
  return url.pathname + url.search + url.hash;
}

export function defaultLoginRoute({ isOwner, permissions = [] }) {
  if (isOwner || permissions.includes('dashboard:read') || permissions.includes('dashboard:full')) return '/dashboard';
  if (['salesorders:submit', 'salesorders:manage', 'salesorders:full'].some(key => permissions.includes(key))) {
    return '/sales-orders';
  }
  if (permissions.includes('gateway:read') || permissions.includes('gateway:full')) return '/inventory/operations';
  if (boardWorkReads.some(key => permissions.includes(key)) || permissions.includes('board:full')) return '/manufacturing/work';
  if (boardPlanReads.some(key => permissions.includes(key))) return '/manufacturing/orders';
  if (permissions.includes('production:create') || permissions.includes('production:full')) return '/manufacturing/chopping';
  return '/dashboard';
}
