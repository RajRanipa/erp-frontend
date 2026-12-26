// Follow only internal return paths. Middleware will check the destination's permissions.
export function loginDestination(next, origin) {
  if (!next?.startsWith('/') || next.startsWith('//') || next.includes('\\')) return null;
  const url = new URL(next, origin);
  if (url.origin !== origin || url.pathname.startsWith('//') ||
      ['/login', '/signup'].includes(url.pathname)) return null;
  return url.pathname + url.search + url.hash;
}
