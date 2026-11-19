import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SecretInput } from './secret-input';

function Harness() {
  const [value, setValue] = useState('');
  return <>
    <SecretInput aria-label="Integration secret" value={value} onValueChange={setValue} />
    <output data-testid="raw">{value}</output>
  </>;
}

afterEach(() => { cleanup(); });

describe('SecretInput', () => {
  it('reveals only the first three characters and keeps the full value', () => {
    render(<Harness />);
    const input = screen.getByLabelText('Integration secret');

    fireEvent.change(input, { target: { value: 'abc' } });
    expect(input.value).toBe('abc');
    expect(screen.getByTestId('raw').textContent).toBe('abc');

    fireEvent.change(input, { target: { value: 'abcd' } });
    expect(input.value).toBe('abc\u2022');
    expect(screen.getByTestId('raw').textContent).toBe('abcd');

    fireEvent.change(input, { target: { value: 'abc\u2022e' } });
    expect(input.value).toBe('abc\u2022\u2022');
    expect(screen.getByTestId('raw').textContent).toBe('abcde');
  });

  it('reconstructs the raw value after deleting masked characters', () => {
    render(<Harness />);
    const input = screen.getByLabelText('Integration secret');

    fireEvent.change(input, { target: { value: 'secret-key' } });
    expect(input.value).toBe('sec\u2022\u2022\u2022\u2022\u2022\u2022\u2022');
    expect(screen.getByTestId('raw').textContent).toBe('secret-key');

    fireEvent.change(input, { target: { value: 'sec\u2022\u2022\u2022\u2022\u2022\u2022' } });
    expect(screen.getByTestId('raw').textContent).toBe('secret-ke');
    expect(input.value).toBe('sec\u2022\u2022\u2022\u2022\u2022\u2022');
  });
});
