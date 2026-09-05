export default function DataTable({ headers = [], minWidth = 720, children }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm" style={{ minWidth }}>
        <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
          <tr>
            {headers.map((header) => {
              const label = header.label ?? header;
              const align = header.align === 'right' ? 'text-right' : '';
              return <th key={label} className={`pb-3 font-medium ${align}`}>{label}</th>;
            })}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
