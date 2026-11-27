import { ArrowLeft, Check, Receipt, Upload } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useBack } from '../../hooks/use-back';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { FormSelect } from '../../components/ui/FormSelect';
import { Input } from '../../components/ui/input';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { paymentApi } from '../../lib/api';
import { JERSEY_SIZE_OPTIONS, PAYMENT_METHOD_OPTIONS, ENTRY_PAYMENT_LABELS, paymentTone, MAX_PROOF_BYTES } from '../../lib/payments';

function fmt(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-PH', {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila',
  });
}

function emptyForm(players) {
  return {
    method: 'gcash', reference: '', amountPaid: '', confirmed: false, proof: null,
    jerseySizes: Object.fromEntries(players.map(player => [player.playerId, ''])),
  };
}

export default function PaymentPage() {
  const { id } = useParams();
  const goBack = useBack('/player/entries');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null);
  const [step, setStep] = useState('edit');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    const { data: payload } = await paymentApi.entry(id);
    setData(payload);
    setForm(current => current ?? emptyForm(payload.jerseyPlayers));
  }, [id]);

  useEffect(() => {
    let active = true;
    paymentApi.entry(id)
      .then(({ data: payload }) => {
        if (!active) return;
        setData(payload);
        setForm(emptyForm(payload.jerseyPlayers));
      })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [id]);

  if (error) {
    return (
      <Page>
        <PageHeader title="Payment" />
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>
      </Page>
    );
  }
  if (!data || !form) return <Page><p className="text-sm text-muted-foreground">Loading payment…</p></Page>;

  const { entry, payment, jerseyOption, jerseyPlayers, canSubmit, readOnly, blockReason, submissions } = data;
  const amountOk = form.amountPaid !== '' && Math.round(Number(form.amountPaid) * 100) === Math.round(Number(entry.amount) * 100);
  const jerseysOk = !jerseyOption || jerseyPlayers.every(player => form.jerseySizes[player.playerId]);
  const proofOk = Boolean(form.proof) && form.proof.size <= MAX_PROOF_BYTES;
  const referenceOk = form.reference.trim().length >= 3;
  const readyToReview = canSubmit && amountOk && jerseysOk && proofOk && referenceOk;

  function update(field, value) {
    setForm(current => ({ ...current, [field]: value }));
  }

  function chooseProof(file) {
    if (!file) return update('proof', null);
    if (file.size > MAX_PROOF_BYTES) {
      toast.error('The proof must be 5 MB or smaller');
      return update('proof', null);
    }
    return update('proof', file);
  }

  async function submit() {
    setSubmitting(true);
    try {
      const body = new FormData();
      body.append('reference', form.reference.trim());
      body.append('method', form.method);
      body.append('amountPaid', form.amountPaid);
      body.append('confirmed', 'true');
      if (jerseyOption) {
        body.append('jerseySizes', JSON.stringify(jerseyPlayers.map(player => ({
          playerId: player.playerId, size: form.jerseySizes[player.playerId],
        }))));
      }
      body.append('proof', form.proof);
      await paymentApi.submit(id, body);
      toast.success('Payment proof sent. The organizer will review it.');
      setForm(emptyForm(jerseyPlayers));
      setStep('edit');
      await load();
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Page>
      <Button variant="link" size="sm" className="h-auto w-fit p-0 text-brand-accent" onClick={goBack}>
        <ArrowLeft size={14} /> Back to my entries
      </Button>
      <PageHeader
        title={`Pay for ${entry.entryCode || 'your entry'}`}
        description={`${entry.tournamentName ? `${entry.tournamentName} · ` : ''}${entry.category}${entry.teamName ? ` · ${entry.teamName}` : ''}`}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="border-0 bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="font-display text-lg text-foreground">Amount and deadline</CardTitle>
            <CardDescription>{entry.players.join(' & ')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between"><span className="text-muted-foreground">Amount due</span><span className="font-semibold text-foreground">₱{Number(entry.amount).toLocaleString()}</span></div>
            <div className="flex items-center justify-between"><span className="text-muted-foreground">Payment deadline</span><span className="text-foreground">{fmt(entry.paymentDeadline)}</span></div>
            <div className="flex items-center justify-between"><span className="text-muted-foreground">Status</span>
              <StatusPill tone={paymentTone(entry.status)} className="capitalize">{ENTRY_PAYMENT_LABELS[entry.status] ?? entry.status}</StatusPill>
            </div>
            {payment.gcashQrUrl && (
              <div className="space-y-1">
                <p className="text-xs uppercase text-muted-foreground">GCash QR</p>
                <a href={payment.gcashQrUrl} target="_blank" rel="noreferrer">
                  <img src={payment.gcashQrUrl} alt="GCash QR code" className="max-h-64 rounded-lg border border-border" />
                </a>
              </div>
            )}
            {payment.bankDetails && (
              <div className="space-y-1">
                <p className="text-xs uppercase text-muted-foreground">Bank details</p>
                <p className="whitespace-pre-wrap text-foreground">{payment.bankDetails}</p>
              </div>
            )}
            {payment.refundPolicyText && (
              <div className="space-y-1">
                <p className="text-xs uppercase text-muted-foreground">Refund policy</p>
                <p className="whitespace-pre-wrap text-foreground">{payment.refundPolicyText}</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-0 bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-display text-lg text-foreground"><Receipt size={18} /> Submitted proofs</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {submissions.length === 0 ? (
              <p className="text-muted-foreground">No proof sent yet.</p>
            ) : submissions.map(item => (
              <div key={item.id} className="rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-foreground">Ref {item.reference}</span>
                  <StatusPill tone={item.status === 'pending' ? 'warning' : item.status === 'paid' ? 'success' : 'danger'} className="capitalize">
                    {item.status === 'pending' ? 'Waiting for review' : item.status === 'paid' ? 'Confirmed' : 'Rejected'}
                  </StatusPill>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">Sent by {item.submittedBy || 'a partner'} · {fmt(item.submittedAt)}</p>
                {item.status === 'failed' && (
                  <p className="mt-2 text-destructive">{item.rejectionReason}{item.rejectionNote ? ` — ${item.rejectionNote}` : ''}</p>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="font-display text-lg text-foreground">{readOnly ? 'Payment handled by another player' : 'Send payment proof'}</CardTitle>
          <CardDescription>
            {readOnly
              ? `Payment is handled by ${entry.handledBy}. Only the entry submitter can send or resend the proof.`
              : 'Only the entry submitter can send the proof. The amount must match exactly.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {readOnly ? (
            <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3 text-sm">
              <p className="text-foreground">Payment is handled by <span className="font-semibold">{entry.handledBy}</span>.</p>
              <p className="text-muted-foreground">Amount due: ₱{Number(entry.amount).toLocaleString()} · Pay by {fmt(entry.paymentDeadline)} · Entry code <span className="font-mono">{entry.entryCode}</span></p>
            </div>
          ) : !canSubmit ? (
            <p className="rounded-lg border border-border bg-muted/20 p-3 text-sm text-muted-foreground">{blockReason}</p>
          ) : step === 'edit' ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <FormSelect label="Payment method" value={form.method} onValueChange={value => update('method', value)} options={PAYMENT_METHOD_OPTIONS} />
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground" htmlFor="reference">Reference number</label>
                <Input id="reference" value={form.reference} maxLength={50} onChange={event => update('reference', event.target.value)} placeholder="e.g. GCash ref or bank reference" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground" htmlFor="amount">Amount paid (PHP {Number(entry.amount).toLocaleString()})</label>
                <Input id="amount" inputMode="decimal" value={form.amountPaid} onChange={event => update('amountPaid', event.target.value)} placeholder={String(entry.amount)} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground" htmlFor="proof">Screenshot or receipt (image or PDF, 5 MB max)</label>
                <Input id="proof" type="file" accept="image/*,application/pdf" onChange={event => chooseProof(event.target.files?.[0])} />
              </div>
              {jerseyOption && (
                <div className="sm:col-span-2 space-y-3 rounded-lg border border-border p-3">
                  <p className="text-sm font-medium text-foreground">Jersey sizes</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {jerseyPlayers.map(player => (
                      <FormSelect
                        key={player.playerId}
                        label={`Jersey size for ${player.name}`}
                        value={form.jerseySizes[player.playerId]}
                        onValueChange={value => setForm(current => ({
                          ...current, jerseySizes: { ...current.jerseySizes, [player.playerId]: value },
                        }))}
                        options={[{ value: '', label: `Size for ${player.name}` }, ...JERSEY_SIZE_OPTIONS]}
                      />
                    ))}
                  </div>
                </div>
              )}
              <div className="flex justify-end sm:col-span-2">
                <Button className="max-sm:w-full" disabled={!readyToReview} onClick={() => setStep('confirm')}>
                  Review details
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4 text-sm">
              <p className="font-medium text-foreground">Confirm these details</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <div><p className="text-xs uppercase text-muted-foreground">Entry code</p><p className="font-mono text-foreground">{entry.entryCode}</p></div>
                <div><p className="text-xs uppercase text-muted-foreground">Method</p><p className="text-foreground">{form.method === 'gcash' ? 'GCash' : 'Bank transfer'}</p></div>
                <div><p className="text-xs uppercase text-muted-foreground">Reference</p><p className="text-foreground">{form.reference.trim()}</p></div>
                <div><p className="text-xs uppercase text-muted-foreground">Amount</p><p className="text-foreground">₱{Number(form.amountPaid).toLocaleString()}</p></div>
                <div><p className="text-xs uppercase text-muted-foreground">Proof</p><p className="text-foreground">{form.proof?.name}</p></div>
              </div>
              {jerseyOption && (
                <ul className="list-disc pl-5 text-foreground">
                  {jerseyPlayers.map(player => <li key={player.playerId}>{player.name}: {form.jerseySizes[player.playerId]}</li>)}
                </ul>
              )}
              <label className="flex items-start gap-2 text-foreground">
                <input type="checkbox" className="mt-1" checked={form.confirmed} onChange={event => update('confirmed', event.target.checked)} />
                <span>I confirm the details above are correct and match my payment.</span>
              </label>
              <div className="flex flex-wrap justify-end gap-2 max-sm:*:flex-1">
                <Button variant="outline" onClick={() => setStep('edit')}>Edit</Button>
                <Button disabled={!form.confirmed || submitting} onClick={submit}>
                  <Upload size={14} /> {submitting ? 'Sending…' : 'Submit payment'}
                </Button>
              </div>
            </div>
          )}
          {!amountOk && form.amountPaid !== '' && canSubmit && (
            <p className="flex items-center gap-2 text-xs text-destructive"><Check size={12} /> The amount must be exactly PHP {Number(entry.amount).toLocaleString()}.</p>
          )}
        </CardContent>
      </Card>
    </Page>
  );
}
