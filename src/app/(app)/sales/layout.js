import DisplayBar from '@/Components/layout/DisplayBar';
import DisplayMain from '@/Components/layout/DisplayMain';

export default function SalesLayout({ children }) {
  return <>
    <DisplayBar title="Sales" href="/sales" />
    <DisplayMain>{children}</DisplayMain>
  </>;
}
