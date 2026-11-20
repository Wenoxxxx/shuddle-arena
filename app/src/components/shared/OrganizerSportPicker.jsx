import { useState } from 'react';
import { useAuth } from '../../app/auth';
import { apiRequest } from '../../lib/api';
import { SPORT_OPTIONS } from '../../lib/sports';
import { Button } from '../ui/Button';

/** One-time sport choice for organizers with no saved sport; saves it and reloads the identity. */
export default function OrganizerSportPicker() {
  const { refresh } = useAuth();
  const [sport, setSport] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await apiRequest('/organizer/sport', { method: 'PATCH', body: { sport } });
      await refresh();
    } catch (e) {
      setError(e.message);
    } finally { setSaving(false); }
  };

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-foreground">Which sport do you organize?</legend>
      <div className="flex flex-wrap gap-4">
        {SPORT_OPTIONS.map(option => (
          <label key={option.value} className="flex items-center gap-2 text-sm">
            <input type="radio" name="organizer-sport-choice" value={option.value}
              checked={sport === option.value} onChange={() => setSport(option.value)} />
            {option.label}
          </label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Your tournaments will use this sport. After saving, only staff can change it.</p>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end">
        <Button size="sm" onClick={save} disabled={!sport || saving}
          className="bg-brand-accent text-white hover:bg-[#094d12] disabled:opacity-40">
          Save sport
        </Button>
      </div>
    </fieldset>
  );
}
