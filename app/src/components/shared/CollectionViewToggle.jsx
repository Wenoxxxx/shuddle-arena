import { LayoutGrid, List } from 'lucide-react';

/**
 * Switch a card collection between the grid and the list layout.
 * @param {{view: 'grid' | 'list', onChange: (view: 'grid' | 'list') => void, label: string}} props - Current layout, setter and accessible name.
 * @returns {import('react').ReactElement} The toggle.
 */
export default function CollectionViewToggle({ view, onChange, label }) {
  return (
    <div className="collection-view-toggle" data-view={view} role="group" aria-label={label}>
      <button type="button" aria-pressed={view === 'grid'} onClick={() => onChange('grid')}>
        <LayoutGrid size={16} aria-hidden="true" />
        Grid
      </button>
      <button type="button" aria-pressed={view === 'list'} onClick={() => onChange('list')}>
        <List size={16} aria-hidden="true" />
        List
      </button>
    </div>
  );
}
