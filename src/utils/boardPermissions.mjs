export const boardStages = [
  ['draw', 'Drawing', 'board:drawing:read'],
  ['dry', 'Drying', 'board:drying:read'],
  ['edge', 'Edging & sizing', 'board:edging:read'],
  ['pack', 'Packing', 'board:packing:read'],
];
export const boardPlanReads = ['board:plans:read', ...boardStages.map(([, , permission]) => permission)];
export const boardWorkReads = ['board:orders:read', 'board:mixing:read', 'board:reports:read'];
export const manufacturingReads = ['manufacturing:read', ...boardPlanReads, ...boardWorkReads];
