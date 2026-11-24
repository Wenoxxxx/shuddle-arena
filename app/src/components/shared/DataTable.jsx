import { Table, TableBody, TableHead, TableHeader, TableRow } from '../ui/table';
import { cn } from '../../lib/utils';

/** Bordered card table. Children are rows: TableRow/TableCell from ui/table (plain tr/td still work). */
export default function DataTable({ headers = [], minWidth = 640, children }) {
  return (
    <div className="min-w-0 w-full overflow-hidden rounded-[8px] border border-border bg-card text-card-foreground shadow-xs">
      <Table className="text-left text-xs sm:text-sm" style={{ minWidth }}>
        <TableHeader className="border-b border-brand-accent/15 bg-brand-accent/5 text-[11px] uppercase tracking-wider">
          <TableRow className="border-0 hover:bg-transparent">
            {headers.map((header) => {
              const label = header.label ?? header;
              return <TableHead key={label} className={cn('h-auto px-3 py-2.5 font-semibold text-muted-foreground', header.align === 'right' && 'text-right')}>{label}</TableHead>;
            })}
          </TableRow>
        </TableHeader>
        <TableBody className="divide-y divide-border/60">{children}</TableBody>
      </Table>
    </div>
  );
}
