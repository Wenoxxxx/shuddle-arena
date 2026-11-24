import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import DatePicker from './DatePicker';
import DateTimePicker from './DateTimePicker';

afterEach(cleanup);

test('date and time combine, and an incomplete value is empty', () => {
  const onChange = vi.fn();
  render(<DateTimePicker label="Start" value="2026-03-04T09:00" onChange={onChange} />);
  fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '10:30' } });
  expect(onChange).toHaveBeenLastCalledWith('2026-03-04T10:30');
  fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '' } });
  expect(onChange).toHaveBeenLastCalledWith('');
});

test('month mode picks a YYYY-MM key and a required picker has no Clear', async () => {
  const onChange = vi.fn();
  render(<DatePicker mode="month" required label="Month" value="2026-03" max="2026-05" onChange={onChange} />);
  fireEvent.click(screen.getByRole('button', { name: /^Month: / }));
  const january = await screen.findByRole('button', { name: /January/ });
  expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
  expect(screen.getByRole('button', { name: /June/ }).disabled).toBe(true);
  fireEvent.click(january);
  expect(onChange).toHaveBeenCalledWith('2026-01');
});
