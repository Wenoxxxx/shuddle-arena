import { buttonVariants } from '../ui/Button';
import { Badge } from '../ui/badge';
import { authApi } from '../../lib/api';
import { useIntegrationStatus } from '../../lib/use-integration-status';

export default function GoogleAuthButton({ role, disabled = false }) {
  const available = useIntegrationStatus('google', null);
  const unavailable = available === false;
  const blocked = disabled || available !== true;
  return (
    <div className="auth-google-wrap">
    <a href={authApi.googleUrl(role)} aria-disabled={blocked} aria-describedby={unavailable ? 'google-auth-unavailable' : undefined} tabIndex={disabled ? -1 : undefined}
      onClick={event => { if (blocked) event.preventDefault(); }}
      className={`${buttonVariants({ variant: 'outline' })} auth-google`}>
      <svg aria-hidden="true" viewBox="0 0 48 48" width="18" height="18">
        <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5h6.6c3.9-3.6 6.1-8.8 6.1-14.9Z" />
        <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.8l-6.6-5c-1.8 1.2-4 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.4H5.8v5.2A20 20 0 0 0 24 44Z" />
        <path fill="#FBBC05" d="M12.6 27.7a12 12 0 0 1 0-7.4v-5.2H5.8a20 20 0 0 0 0 17.8l6.8-5.2Z" />
        <path fill="#EA4335" d="M24 12c3 0 5.7 1 7.8 3l5.8-5.8A19.3 19.3 0 0 0 24 4 20 20 0 0 0 5.8 15.1l6.8 5.2C14.2 15.6 18.7 12 24 12Z" />
      </svg>
      <span>Continue with Google</span>
      <Badge variant="secondary" className={unavailable ? '' : 'invisible'} aria-hidden={!unavailable}>Unavailable</Badge>
    </a>
    {unavailable && <span id="google-auth-unavailable" role="tooltip" className="auth-google-tooltip">Will be back soon</span>}
    </div>
  );
}
