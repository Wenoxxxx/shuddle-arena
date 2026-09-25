export default function DataTable({ headers = [], minWidth = 640, children }) {
  return (
    <div className="min-w-0 w-full overflow-x-auto rounded-2xl border border-border bg-white shadow-xs [webkit-overflow-scrolling:touch]">
      <table className="w-full text-left text-xs sm:text-sm" style={{ minWidth }}>
        <thead className="border-b border-border bg-muted/30 text-[11px] uppercase tracking-wider text-muted-foreground">
          <tr>
            {headers.map((header) => {
              const label = header.label ?? header;
              const align = header.align === 'right' ? 'text-right' : '';
              return <th key={label} className={`px-4 py-3 font-bold ${align}`}>{label}</th>;
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">{children}</tbody>
      </table>
    </div>
  );
}
