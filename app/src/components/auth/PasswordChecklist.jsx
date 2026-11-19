import { Check, Circle } from 'lucide-react';
import { PASSWORD_RULES as RULES } from '../../lib/password-rules';

const LEVELS = ['Too weak', 'Too weak', 'Weak', 'Fair', 'Good', 'Strong'];

/** Strength bar plus a live checklist of the password rules. */
export default function PasswordChecklist({ value, id }) {
  const passed = RULES.filter(rule => rule.test(value)).length;
  return (
    <div className="auth-strength" id={id}>
      <div className="auth-strength-bar" data-level={value ? passed : 0} aria-hidden="true">
        {RULES.map((rule, index) => <span key={rule.label} data-on={Boolean(value) && index < passed} />)}
      </div>
      <p className="auth-strength-label" aria-live="polite">
        Strength: <strong>{value ? LEVELS[passed] : '—'}</strong>
      </p>
      <ul className="auth-checklist">
        {RULES.map(rule => {
          const met = rule.test(value);
          return (
            <li key={rule.label} data-met={met}>
              {met ? <Check aria-hidden="true" /> : <Circle aria-hidden="true" />}
              <span>{rule.label}</span>
              <span className="sr-only">{met ? ' (met)' : ' (not met)'}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
