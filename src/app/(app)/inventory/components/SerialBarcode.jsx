import { rollBarcodeModules } from '@/lib/rollBarcode.mjs';

export default function SerialBarcode({ serialNo }) {
  const modules = rollBarcodeModules(serialNo);
  if (!modules) return null;
  const quietZone = 12;
  const height = 32;
  const width = modules.length + quietZone * 2;
  const bars = Array.from(modules, (bit, index) =>
    bit === '1' ? `M${index + quietZone} 0v${height}h1V0Z` : '',
  ).join('');
  return <svg
    role="img"
    aria-label={`Code 128 barcode for serial ${serialNo}`}
    className="serial-barcode h-auto w-full max-w-64 self-start bg-white"
    viewBox={`0 0 ${width} ${height}`}
    width={width}
    height={height}
    shapeRendering="crispEdges"
  >
    <rect width={width} height={height} fill="#fff" />
    <path d={bars} fill="#000" />
  </svg>;
}
