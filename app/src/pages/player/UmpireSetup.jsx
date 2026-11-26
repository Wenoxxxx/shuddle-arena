import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/Button';

const sides = ['A', 'B'];
const playersOn = (match, side) => match.sides[side === 'A' ? 0 : 1]?.players ?? [];
const surname = name => name.trim().split(/\s+/).at(-1);
const teamLabel = (match, side) => playersOn(match, side).map(player => surname(player.name)).join(' / ') || `Team ${side}`;

function Option({ selected, onClick, children, align = 'center' }) {
  return <Button type="button" variant={selected ? 'default' : 'outline'} aria-pressed={selected}
    onClick={onClick} className={`h-auto min-h-16 min-w-0 flex-col whitespace-normal break-words rounded-xl border-2 px-3 py-2 ${align === 'left' ? 'items-start text-left' : 'items-center text-center'}`}>
    {children}
  </Button>;
}

const options = 'grid grid-cols-2 gap-2.5';
const stepLabel = 'mb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground';
const question = 'mb-2.5 text-lg font-semibold';

export function CoinToss({ match, busy, onSave }) {
  const [servingTeam, setServingTeam] = useState('A');
  const [selectedServer, setSelectedServer] = useState('');
  const [selectedReceiver, setSelectedReceiver] = useState('');
  const [endA, setEndA] = useState('near');
  const receivingTeam = servingTeam === 'A' ? 'B' : 'A';
  const servers = playersOn(match, servingTeam);
  const receivers = playersOn(match, receivingTeam);
  const doubles = servers.length > 1 || receivers.length > 1;
  const server = servers.length === 1 ? servers[0] : servers.find(player => String(player.id) === selectedServer);
  const receiver = receivers.length === 1 ? receivers[0] : receivers.find(player => String(player.id) === selectedReceiver);
  const left = endA === 'near';
  const labelA = teamLabel(match, 'A');
  const hint = !server ? 'Choose who serves' : !receiver ? 'Choose who receives' : '';

  return <form onSubmit={event => {
    event.preventDefault();
    if (!busy && server && receiver) onSave({
      serverSide: servingTeam, serverPlayerId: String(server.id), receiverPlayerId: String(receiver.id), endA,
    });
  }}>
    <fieldset disabled={busy} aria-label="Coin toss" className="grid min-w-0 gap-5">
      <section>
        <h3 className={stepLabel}>Step 1</h3>
        <p className={question}>Who serves first?</p>
        <div className={options}>
          {sides.map(side => <Option key={side} align="left" selected={servingTeam === side}
            onClick={() => {
              if (servingTeam === side) return;
              setServingTeam(side);
              setSelectedServer('');
              setSelectedReceiver('');
            }}>
            <span className="text-xs uppercase tracking-wider opacity-75">{teamLabel(match, side)}</span>
            <span className="normal-case">{playersOn(match, side).map(player => player.name).join(' & ')}</span>
          </Option>)}
        </div>
        <p className="mt-2.5 text-sm text-muted-foreground">{teamLabel(match, receivingTeam)} receives.</p>
      </section>

      {doubles && <section>
        <h3 className={stepLabel}>Step 2</h3>
        <p className={question}>Which players start?</p>
        <div className="grid gap-4">
          {[
            { role: 'Server', side: servingTeam, players: servers, selected: server, choose: setSelectedServer },
            { role: 'Receiver', side: receivingTeam, players: receivers, selected: receiver, choose: setSelectedReceiver },
          ].map(({ role, side, players, selected, choose }) => <div key={role} role="group" aria-label={role}>
            <p className="mb-2 text-sm font-semibold">{role} · {teamLabel(match, side)}</p>
            <div className={options}>
              {players.map(player => <Option key={player.id} selected={selected?.id === player.id}
                onClick={() => choose(String(player.id))}>{player.name}</Option>)}
            </div>
          </div>)}
        </div>
      </section>}

      <section>
        <h3 className={stepLabel}>Step {doubles ? 3 : 2}</h3>
        <p className={question}>Which side does {labelA} start on?</p>
        <div className="grid grid-cols-2 gap-2.5 min-[521px]:grid-cols-[1fr_1fr_1.2fr]">
          <Option selected={left} onClick={() => setEndA('near')}>Left</Option>
          <Option selected={!left} onClick={() => setEndA('far')}>Right</Option>
          <div className="col-span-2 grid min-w-0 place-items-center rounded-xl border-2 bg-card p-2 min-[521px]:col-span-1">
            <svg viewBox="0 0 120 60" role="img" aria-label={`${labelA} starts on the ${left ? 'left' : 'right'}`}
              className="max-h-[84px] w-full">
              <rect x="2" y="2" width="116" height="56" className="fill-muted stroke-muted-foreground" strokeWidth="2" />
              <rect x={left ? 2 : 60} y="2" width="58" height="56" className="fill-brand-accent" />
              <line x1="60" y1="2" x2="60" y2="58" className="stroke-muted-foreground" strokeWidth="3" />
              <text textAnchor="middle" className="fill-white text-[9px] font-bold">
                {playersOn(match, 'A').map((player, index, team) => <tspan key={player.id} x={left ? 31 : 89}
                  y={team.length > 1 ? 30 + index * 11 : 34}>{surname(player.name)}</tspan>)}
              </text>
            </svg>
          </div>
        </div>
      </section>

      <div className={`grid min-h-14 items-center rounded-xl px-4 py-3 text-sm ${hint ? 'border border-dashed text-muted-foreground' : 'bg-brand-accent/10'}`}>
        {hint ? 'Your selections will appear here.' : <span><strong>{server.name}</strong> serves to <strong>{receiver.name}</strong> from the right service court. {labelA} starts on the {left ? 'left' : 'right'}.</span>}
      </div>
      <div>
        <Button type="submit" disabled={Boolean(hint) || busy} className="min-h-[60px] w-full rounded-xl text-lg">Start match</Button>
        {hint && <p className="mt-2 text-center text-sm text-muted-foreground" aria-live="polite">{hint}</p>}
      </div>
    </fieldset>
  </form>;
}

function savedAbsences(match) {
  if (match.defaultAbsentPlayerIds?.length) return match.defaultAbsentPlayerIds.map(String);
  return sides.filter(side => match.defaultAbsentSide === side || match.defaultAbsentSide === 'both')
    .flatMap(side => playersOn(match, side).map(player => String(player.id)));
}

function formatTime(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function MatchCheckIn({ match, timerMinutes, busy, onStartTimer, onAttendance, onContinue, onFinalize }) {
  const [draftAbsences, setDraftAbsences] = useState([]);
  const [clock, setClock] = useState(Date.now);
  const finalizedDeadline = useRef(null);
  const running = Boolean(match.defaultDueAt);
  const dueAt = running ? new Date(match.defaultDueAt).getTime() : null;
  const scheduledAt = new Date(match.scheduledAt).getTime();
  useEffect(() => {
    const interval = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);
  const remaining = running ? Math.max(0, Math.ceil((dueAt - clock) / 1000)) : timerMinutes * 60;
  const absentIds = running ? savedAbsences(match) : draftAbsences;
  const absentTeams = sides.filter(side => playersOn(match, side).some(player => absentIds.includes(String(player.id))));
  const absentNames = sides.flatMap(side => playersOn(match, side))
    .filter(player => absentIds.includes(String(player.id))).map(player => player.name);
  const allPresent = absentNames.length === 0;
  const toggle = id => {
    const next = absentIds.includes(id) ? absentIds.filter(item => item !== id) : [...absentIds, id];
    if (running) onAttendance({ absentPlayerIds: next });
    else setDraftAbsences(next);
  };
  const expired = running && remaining === 0;
  useEffect(() => {
    if (!expired || busy || finalizedDeadline.current === dueAt) return;
    finalizedDeadline.current = dueAt;
    onFinalize();
  }, [busy, dueAt, expired, onFinalize]);

  return <section className="grid gap-5">
    <div className="grid gap-1 text-center">
      <h3 className={stepLabel}>Default timer</h3>
      <p role="timer" className={`font-bold tabular-nums tracking-tight ${allPresent ? 'text-4xl text-brand-accent' : `text-6xl ${remaining <= 10 ? 'text-destructive' : ''}`}`}>
        {allPresent ? 'Cancelled' : formatTime(remaining)}
      </p>
      <p className="text-sm text-muted-foreground">{allPresent ? 'All players are present. The timer is cancelled.'
        : 'If a player is still absent at 0:00, their side forfeits. If both sides have absences, the organizer decides the result.'}</p>
    </div>
    {sides.map(side => <section key={side}>
      <h3 className={stepLabel}>{teamLabel(match, side)}</h3>
      {playersOn(match, side).map(player => {
        const id = String(player.id);
        const absent = absentIds.includes(id);
        return <div key={id} className="flex flex-wrap items-center justify-between gap-2 border-t py-3">
          <div className="min-w-0">
            <p className="break-words font-semibold">{player.name}</p>
            <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${absent ? 'bg-destructive/10 text-destructive' : 'bg-brand-accent/10 text-brand-accent'}`}>
              {absent ? 'Absent' : 'Present'}
            </span>
          </div>
          <Button type="button" variant={absent ? 'default' : 'outline'} disabled={busy || expired}
            aria-label={`${absent ? 'Player arrived' : 'Mark absent'}: ${player.name}`} onClick={() => toggle(id)}>
            {absent ? 'Player arrived' : 'Mark absent'}
          </Button>
        </div>;
      })}
    </section>)}
    <div className="grid gap-2">
      {!running && !allPresent && <Button type="button" variant="outline" disabled={busy || clock < scheduledAt}
        onClick={async () => {
          if (await onStartTimer({ absentSide: absentTeams.length === 2 ? 'both' : absentTeams[0], absentPlayerIds: absentIds })) {
            setDraftAbsences([]);
          }
        }}>Start default timer</Button>}
      {!running && !allPresent && clock < scheduledAt && <p className="text-center text-sm text-muted-foreground">The default timer can start at the scheduled match time.</p>}
      {expired && <Button type="button" variant="outline" disabled={busy} onClick={onFinalize}>Record default result</Button>}
      <Button type="button" className="min-h-[60px] w-full rounded-xl text-lg" disabled={busy || !allPresent || running}
        onClick={onContinue}>Continue to coin toss</Button>
      {!allPresent && <p aria-live="polite" className="text-center text-sm text-muted-foreground">Waiting for {absentNames.join(', ')}</p>}
    </div>
  </section>;
}
