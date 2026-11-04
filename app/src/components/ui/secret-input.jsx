import { useLayoutEffect, useRef } from 'react';
import { maskSecret } from '../../lib/mask-secret';
import { Input } from './input';

/**
 * Password-style input that keeps the first three characters readable.
 * The displayed value is masked, so edits are reconstructed from the input diff
 * before the raw value is sent back to the parent.
 */
export function SecretInput({ value, onValueChange, ...props }) {
  const input = useRef(null);
  const caret = useRef(null);

  useLayoutEffect(() => {
    if (caret.current == null || !input.current) return;
    input.current.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [value]);

  const handleChange = event => {
    const previous = maskSecret(value);
    const next = event.target.value;
    const shortest = Math.min(previous.length, next.length);
    let start = 0;
    while (start < shortest && previous[start] === next[start]) start += 1;
    let end = 0;
    while (end < shortest - start
      && previous[previous.length - 1 - end] === next[next.length - 1 - end]) end += 1;
    const inserted = next.slice(start, next.length - end);
    onValueChange(value.slice(0, start) + inserted + value.slice(value.length - end));
    caret.current = start + inserted.length;
  };

  return <Input {...props} ref={input} type="text" value={maskSecret(value)} onChange={handleChange} />;
}

export default SecretInput;
