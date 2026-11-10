export default function DataTable({ headers = [], minWidth = 640, children }) {
  return (
    <div className="min-w-0 w-full overflow-x-auto rounded-xl border border-border bg-card text-card-foreground shadow-xs [webkit-overflow-scrolling:touch]">
      <table className="w-full text-left text-xs sm:text-sm" style={{ minWidth }}>
        <thead className="border-b border-brand-accent/15 bg-brand-accent/5 text-[11px] uppercase tracking-wider text-muted-foreground">
          <tr>
            {headers.map((header) => {
              const label = header.label ?? header;
              const align = header.align === 'right' ? 'text-right' : '';
              return <th key={label} className={`px-3 py-2.5 font-semibold ${align}`}>{label}</th>;
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">{children}</tbody>
      </table>
    </div>
  );
}
