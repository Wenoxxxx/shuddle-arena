import { Navigate, useParams } from 'react-router-dom';

/** The standalone tournament schedule page merged into Matches. */
export default function ScheduleRedirect() {
  const { id } = useParams();
  return <Navigate to={`/player/matches?tournament=${encodeURIComponent(id)}`} replace />;
}
