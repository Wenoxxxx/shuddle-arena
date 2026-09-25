import { Bell, LockKeyhole, Save, ShieldCheck } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';

const toggles = [
  { title: 'Require facility verification', description: 'Review new court listings before they go live.', defaultChecked: true },
  { title: 'Booking notifications', description: 'Send operational alerts to facility staff.', defaultChecked: true },
];

const securityRows = [
  { icon: LockKeyhole, title: 'Change password', description: 'Update your account credentials.' },
  { icon: Bell, title: 'Notification preferences', description: 'Choose which alerts you receive.' },
];

export default function SettingsPage() {
  return (
    <Page className="mx-auto max-w-4xl">
      <PageHeader
        eyebrow="Configuration"
        title="Settings"
        description="Manage platform defaults and administrative controls."
      />
      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-display text-xl text-foreground">
            <ShieldCheck size={19} className="text-brand-accent" /> Platform settings
          </CardTitle>
          <CardDescription>General information shown across the arena.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-2 text-sm font-medium text-foreground">
              Platform name<Input defaultValue="Shuddle Arena" />
            </label>
            <label className="grid gap-2 text-sm font-medium text-foreground">
              Support email<Input type="email" defaultValue="support@shuddlearena.com" />
            </label>
          </div>
          {toggles.map((toggle) => (
            <label key={toggle.title} className="flex items-center justify-between gap-4 rounded-2xl border border-border bg-muted/20 p-4">
              <span>
                <span className="block text-sm font-semibold text-foreground">{toggle.title}</span>
                <span className="mt-1 block text-xs text-muted-foreground">{toggle.description}</span>
              </span>
              <input type="checkbox" defaultChecked={toggle.defaultChecked} className="h-4 w-4 accent-brand-accent" />
            </label>
          ))}
          <div className="flex justify-end border-t border-border pt-5">
            <Button className="bg-brand-accent text-white hover:bg-[#094d12]"><Save size={16} /> Save settings</Button>
          </div>
        </CardContent>
      </Card>
      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-display text-xl text-foreground">
            <LockKeyhole size={19} className="text-brand-accent" /> Security
          </CardTitle>
          <CardDescription>Keep administrator access protected.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {securityRows.map((row) => (
            <button key={row.title} type="button" className="flex w-full items-center gap-3 rounded-xl border border-border p-4 text-left hover:bg-muted/30">
              <row.icon size={18} className="text-brand-accent" />
              <span>
                <span className="block text-sm font-semibold text-foreground">{row.title}</span>
                <span className="block text-xs text-muted-foreground">{row.description}</span>
              </span>
            </button>
          ))}
        </CardContent>
      </Card>
    </Page>
  );
}
