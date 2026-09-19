export default function FilterChips({ options = [], active = 0 }) {
  return (
    <div className="mt-3 sm:mt-4 flex max-w-full items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] flex-nowrap sm:flex-wrap">
      {options.map((option, index) => (
        <span
          key={option}
          className={`shrink-0 whitespace-nowrap cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold transition-colors duration-150 ${
            index === active ? 'bg-brand-accent text-white' : 'bg-muted text-muted-foreground hover:bg-muted/70'
          }`}
        >
          {option}
        </span>
      ))}
    </div>
  );
}
