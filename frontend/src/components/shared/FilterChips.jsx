export default function FilterChips({ options = [], active = 0 }) {
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      {options.map((option, index) => (
        <span
          key={option}
          className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold ${
            index === active ? 'bg-brand-accent text-white' : 'bg-muted text-muted-foreground hover:bg-muted/70'
          }`}
        >
          {option}
        </span>
      ))}
    </div>
  );
}
