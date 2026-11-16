export default function FilterChips({ options = [], active = 0, onChange }) {
  const interactive = typeof onChange === 'function';
  return (
    <div className="flex max-w-full items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] flex-nowrap sm:flex-wrap">
      {options.map((option, index) => {
        const className = `shrink-0 whitespace-nowrap cursor-pointer inline-flex min-h-9 items-center rounded-full px-3 py-2 text-xs font-semibold transition-colors duration-150 ${
          index === active ? 'bg-brand-accent text-white' : 'bg-muted text-muted-foreground hover:bg-muted/70'
        }`;
        return interactive ? (
          <button type="button" key={option} onClick={() => onChange(index)} className={className}>
            {option}
          </button>
        ) : (
          <span key={option} className={className}>{option}</span>
        );
      })}
    </div>
  );
}
