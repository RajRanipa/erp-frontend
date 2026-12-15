import { deleteIcon } from '@/utils/SVG';
import React, { useEffect, useState } from 'react';
import useAuthz from '@/hooks/useAuthz';
import { cn } from '@/utils/cn';

export default function DeleteButton({ onClick, itemName = '', requiredPermissions = '', className = '', disabled = false }) {
  const { can } = useAuthz();
  const [canDelete, setCanDelete] = useState(false);
  const label = itemName ? `Delete ${itemName}` : 'Delete';
  useEffect(() => {
    if (requiredPermissions) {
      const canDelete = can(requiredPermissions);
      return setCanDelete(canDelete)
    }
    setCanDelete(true)
  }, [requiredPermissions, can])
  return (
    <>
      {canDelete && <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={cn("inline-flex items-center justify-center p-1.5 rounded-lg hover:bg-red-50 focus:bg-red-50 text-error cursor-pointer text-xl border border-transparent focus:outline-none focus:ring-3 focus:ring-error/30 focus:border-0.5 focus:border-error disabled:cursor-not-allowed disabled:opacity-60", className)}
        aria-label={label}
        title={label}
      >
        {/* trash svg */}
        {deleteIcon()}
      </button>}
    </>
  );
}
