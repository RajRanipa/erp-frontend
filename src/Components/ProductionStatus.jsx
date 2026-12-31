const styles = {
  DRAFT: ['Draft', 'bg-amber-500/15 text-amber-800 dark:text-amber-300'],
  RELEASED: ['Released', 'bg-blue-500/15 text-blue-700 dark:text-blue-300'],
  IN_PROGRESS: ['In progress', 'bg-purple-500/15 text-purple-700 dark:text-purple-300'],
  COMPLETED: ['Completed', 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'],
  CANCELLED: ['Cancelled', 'bg-red-500/15 text-red-700 dark:text-red-300'],
};

export default function ProductionStatus({ status }) {
  if (!status) return null;
  const [label, color] = styles[status] || [status, 'bg-current/10'];
  return <span className={`inline-flex w-fit rounded-full px-2.5 py-1 text-xs font-semibold ${color}`}>{label}</span>;
}
