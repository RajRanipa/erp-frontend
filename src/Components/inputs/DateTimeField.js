import { cn } from '@/utils/cn';
import { formatDate, formatDateTime, formatTime } from '@/utils/date.mjs';

const presentations = {
  date: { format: formatDate, placeholder: 'DD/MM/YYYY' },
  time: { format: formatTime, placeholder: 'HH:MM:SS AM/PM' },
  'datetime-local': { format: formatDateTime, placeholder: 'DD/MM/YYYY HH:MM:SS AM/PM' },
};

export function isDateTimeField(type) {
  return Object.hasOwn(presentations, type);
}

export default function DateTimeField({ type = 'date', value, className, displayClassName, placeholder, ...props }) {
  const presentation = presentations[type];
  const formattedValue = presentation.format(value, '');

  return (
    <div className="relative min-w-0 w-full">
      <input
        {...props}
        type={type}
        value={value}
        className={cn('peer date-time-field', className)}
      />
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute inset-y-0 left-3 right-9 flex items-center text-sm peer-focus:hidden peer-disabled:opacity-60',
          formattedValue ? 'text-most-text' : 'text-most-text/50',
          displayClassName,
        )}
      >
        <span className="truncate">{formattedValue || placeholder || presentation.placeholder}</span>
      </span>
    </div>
  );
}
