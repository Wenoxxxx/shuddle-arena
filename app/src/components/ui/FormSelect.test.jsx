import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FormSelect } from './FormSelect';

describe('FormSelect', () => {
  it('shows the selected option label, not its raw value', () => {
    render(<FormSelect label="Court" value="665f1c2ab3" onValueChange={() => {}} options={[{ value: '665f1c2ab3', label: 'Court 1' }]} />);
    const trigger = screen.getByRole('combobox', { name: 'Court' });
    expect(trigger.textContent).toContain('Court 1');
    expect(trigger.textContent).not.toContain('665f1c2ab3');
  });
});
