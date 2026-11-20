import { Check } from 'lucide-react';
import { PASSWORD_RULES as RULES } from '../../lib/password-rules';

/** Compact row of password-rule chips that fill in as each rule is met. */
export default function PasswordChecklist({ value, id }) {
  return (
    <ul className="auth-checklist" id={id}>
      {RULES.map(rule => {
        const met = rule.test(value);
        return (
          <li key={rule.label} data-met={met}>
            {met && <Check aria-hidden="true" />}
            <span aria-hidden="true">{rule.short}</span>
            <span className="sr-only">{rule.label}{met ? ' (met)' : ' (not met)'}</span>
          </li>
        );
      })}
    </ul>
  );
}
