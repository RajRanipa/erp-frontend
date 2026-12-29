import { Fragment } from 'react';
import { itemSpecification } from '@/utils/itemSpecifications.mjs';

const temperatureClass = {
  low: 'font-semibold text-emerald-800 dark:text-emerald-300',
  regular: 'font-semibold text-blue-700 dark:text-blue-300',
  high: 'font-semibold text-red-700 dark:text-red-300',
};

export function SpecificationLine({ specifications, className = '', empty = null }) {
  if (!specifications?.length) return empty;
  return <div className={`break-words text-sm text-secondary-text ${className}`}>
    {specifications.map(({ key, text, tone }, index) => <Fragment key={key}>
      {index > 0 && ', '}
      <span className={temperatureClass[tone]}>{text}</span>
    </Fragment>)}
  </div>;
}

export default function ItemSpecifications({ item, className, includeExtras = true, showMissing = true, empty }) {
  return <SpecificationLine
    specifications={itemSpecification(item, { includeExtras, showMissing })}
    className={className} empty={empty}
  />;
}

export function ItemSpecificationField({ item, field, className, empty = '—' }) {
  const specifications = itemSpecification(item, { includeExtras: false }).filter(part => part.key === field);
  return <SpecificationLine specifications={specifications} className={className} empty={empty} />;
}
