import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';

/**
 * Password input with a matching show/hide toggle, shared by every auth form.
 * Renders an optional label action (e.g. "Forgot password?") and a slot below.
 */
export default function PasswordField({
  id,
  label,
  labelAction,
  name,
  value,
  onChange,
  placeholder,
  autoComplete = 'new-password',
  minLength,
  invalid = false,
  describedBy,
  children,
  ...props
}) {
  const [visible, setVisible] = useState(false);
  const labelNode = <Label htmlFor={id} className="auth-label">{label}</Label>;

  return (
    <div>
      {labelAction
        ? <div className="auth-label-row">{labelNode}{labelAction}</div>
        : labelNode}
      <div className="relative">
        <Input
          id={id}
          name={name}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          minLength={minLength}
          required
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          className="pr-10"
          {...props}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => setVisible((current) => !current)}
          className="auth-password-toggle"
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
        >
          {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </Button>
      </div>
      {children}
    </div>
  );
}
