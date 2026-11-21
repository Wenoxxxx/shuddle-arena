import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { tournamentApi } from '../lib/api';

const CurrentTournamentContext = createContext(null);

/**
 * The one tournament this organizer works in. A `?tournament=` deep link is
 * accepted only when the server confirms the organizer manages it.
 */
export function CurrentTournamentProvider({ children, enabled = true }) {
  if (!enabled) return children;
  return <CurrentTournamentState>{children}</CurrentTournamentState>;
}

function CurrentTournamentState({ children }) {
  const [searchParams] = useSearchParams();
  const requested = searchParams.get('tournament') ?? '';
  const [state, setState] = useState({ tournament: null, tournaments: [], loading: true, error: '' });

  const load = useCallback(async requestedId => {
    setState(current => ({ ...current, loading: true, error: '' }));
    try {
      const { data } = await tournamentApi.current(requestedId ? { tournament: requestedId } : {});
      setState({
        tournament: data?.tournament ?? null,
        tournaments: data?.tournaments ?? [],
        loading: false,
        error: '',
      });
    } catch (error) {
      setState(current => ({ ...current, loading: false, error: error.message }));
    }
  }, []);

  useEffect(() => { void load(requested); }, [load, requested]);

  const setCurrent = useCallback(async tournamentId => {
    const { data } = await tournamentApi.setCurrent(tournamentId);
    const next = data?.tournament ?? null;
    // A tournament made current right after it was created is not in the cached list yet; add it so pickers can name it.
    setState(current => ({
      ...current,
      tournament: next,
      tournaments: next && !current.tournaments.some(item => String(item._id) === next.id) ? [next, ...current.tournaments] : current.tournaments,
      error: '',
    }));
  }, []);

  const value = useMemo(() => ({
    ...state,
    setCurrent,
    refresh: () => load(requested),
  }), [state, setCurrent, load, requested]);

  return <CurrentTournamentContext.Provider value={value}>{children}</CurrentTournamentContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components -- provider and hook share context
export function useCurrentTournament() {
  return useContext(CurrentTournamentContext);
}
