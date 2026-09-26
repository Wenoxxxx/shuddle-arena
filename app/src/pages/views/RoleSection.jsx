import Page from '../../components/shared/Page';

export default function RoleSection({ title }) {
  return (
    <Page>
      <div className="flex min-h-48 items-center justify-center rounded-xl border border-dashed border-border bg-card p-6 text-center">
        <div className="max-w-md">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">Coming next</p>
          <h1 className="mt-2 text-xl font-semibold text-brand-text">{title}</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">This workspace is ready for the next feature in this role.</p>
        </div>
      </div>
    </Page>
  );
}
