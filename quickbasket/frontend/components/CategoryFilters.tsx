import { categories as defaultCategories } from '@/constants/catalog';
import type { CategoryOption } from '@/types/catalog';

type CategoryFiltersProps = {
  selected: string;
  onSelect: (category: string) => void;
  categories?: CategoryOption[];
};

export function CategoryFilters({ selected, onSelect, categories = defaultCategories }: CategoryFiltersProps) {
  return (
    <div className="chips" aria-label="Filter products by category">
      {categories.map(({ name, icon }) => (
        <button
          key={name}
          type="button"
          className={selected === name ? 'chip active' : 'chip'}
          aria-pressed={selected === name}
          onClick={() => onSelect(name)}
        >
          <span aria-hidden="true">{icon}</span> {name}
        </button>
      ))}
    </div>
  );
}
