import { useRef } from 'react';
import { Input } from '../ui/input';
import { Label } from '../ui/label';

/** Six single-digit boxes for an emailed code, with paste and arrow-key support. */
export default function OtpInput({ id, value, onChange, label = '6-digit code' }) {
  const inputs = useRef([]);
  return (
    <div className="auth-code-field">
      <Label id={`${id}-label`} htmlFor={id} className="auth-label">{label}</Label>
      <div className="auth-code-inputs">
        {Array.from({ length: 6 }, (_, index) => (
          <Input
            key={index}
            ref={node => { inputs.current[index] = node; }}
            id={index === 0 ? id : `${id}-${index + 1}`}
            aria-label={index === 0 ? undefined : `Code digit ${index + 1}`}
            inputMode="numeric"
            pattern="[0-9]"
            maxLength={6}
            required
            value={value[index] || ''}
            onChange={event => {
              const digits = event.target.value.replace(/\D/g, '').slice(0, 6);
              if (!digits) {
                onChange(value.slice(0, index) + value.slice(index + 1));
                return;
              }
              const next = `${value.slice(0, index)}${digits}${value.slice(index + digits.length)}`.slice(0, 6);
              onChange(next);
              inputs.current[Math.min(index + digits.length, 5)]?.focus();
            }}
            onKeyDown={event => {
              if (event.key === 'Backspace' && !value[index] && index > 0) {
                inputs.current[index - 1]?.focus();
              }
              if (event.key === 'ArrowLeft' && index > 0) inputs.current[index - 1]?.focus();
              if (event.key === 'ArrowRight' && index < 5) inputs.current[index + 1]?.focus();
            }}
            onPaste={event => {
              event.preventDefault();
              const digits = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
              onChange(digits);
              inputs.current[Math.min(digits.length, 5)]?.focus();
            }}
            className="auth-code-input"
          />
        ))}
      </div>
    </div>
  );
}
