export default function StatusNotice({ children, severity = 'warning' }) {
  const isError = severity === 'error';
  const colors = isError
    ? 'border-error/30 bg-error/10 text-error'
    : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300';

  return (
    <div role={isError ? 'alert' : 'status'} className={`rounded-lg border px-3 py-2 text-sm ${colors}`}>
      {children}
    </div>
  );
}
