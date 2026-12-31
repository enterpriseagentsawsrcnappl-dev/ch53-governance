import { Link } from 'react-router-dom';
import { EmptyState, PageHeader } from '../components/ui';

export function NotFoundPage() {
  return (
    <>
      <PageHeader title="Page not found" />
      <EmptyState title="Nothing at this address" text="Use the left menu to reach a page." icon="about" />
      <p><Link to="/">Back to the overview</Link></p>
    </>
  );
}
