import { redirect } from 'next/navigation';

export default function LegacyBomsPage() {
  redirect('/items/boms');
}
