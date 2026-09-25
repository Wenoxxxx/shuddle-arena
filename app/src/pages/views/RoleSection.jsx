import Page from '../../components/shared/Page';

export default function RoleSection({ title }) {
  return (
    <Page>
      <div className="flex min-h-[200px] items-center justify-center rounded-2xl border border-dashed border-border bg-card p-3 text-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">Coming next</p>
          <h1 className="mt-2 font-display text-2xl font-bold text-brand-text">{title}</h1>
          <p className="mt-2 max-w-md text-sm text-muted-foreground">This workspace is ready for the next feature in this role.</p>
        </div>
      </div>
    </Page>
  );
}
