import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import PlayerRecord from '../../components/tournament/PlayerRecord';
import { historyApi } from '../../lib/api';

/** Another player's public tournament record: name, team and completed-tournament results only. */
export default function PlayerProfile() {
  const { id } = useParams();
  const [player, setPlayer] = useState(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    let active = true;
    historyApi.playerRecord(id, { page: 1, limit: 1 })
      .then(result => { if (active) { setPlayer(result?.player ?? null); setError(''); } })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [id, reloadKey]);
  return (
    <Page>
      <PageHeader eyebrow="Player" title={player?.name ?? 'Player record'} description={player ? `Team: ${player.team}` : 'Public tournament results'} />
      {error && <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">{error}<button type="button" className="underline" onClick={() => setReloadKey(value => value + 1)}>Retry</button></p>}
      <Link to="/player/history" className="text-sm font-medium text-brand-accent hover:underline">Tournament history</Link>
      <PlayerRecord key={id} playerId={id} />
    </Page>
  );
}
