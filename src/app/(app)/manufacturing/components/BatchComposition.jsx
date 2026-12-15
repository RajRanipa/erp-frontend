import { mixingMaterialName, mixingWeight } from '../lib/mixing';

export default function BatchComposition({ materials }) {
  if (!materials?.length) return '—';
  return (
    <ul className="space-y-1">
      {materials.map(material => (
        <li key={material.itemId} className="break-words">
          <span>{mixingMaterialName(material)}</span>
          {material.sku ? <span className="ml-1 text-xs text-secondary-text">({material.sku})</span> : null}
          <span className="ml-1 whitespace-nowrap font-medium">{mixingWeight(material.weightKg)}</span>
        </li>
      ))}
    </ul>
  );
}
