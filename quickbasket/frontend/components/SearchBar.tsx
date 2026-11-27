type SearchBarProps = {
  value: string;
  onChange: (value: string) => void;
};

export function SearchBar({ value, onChange }: SearchBarProps) {
  return (
    <label className="search">
      <span aria-hidden="true">⌕</span>
      <input
        aria-label="Search groceries"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Search for milk, bread, fruits..."
      />
    </label>
  );
}
