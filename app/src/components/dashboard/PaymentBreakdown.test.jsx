import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import PaymentBreakdown from './PaymentBreakdown';

afterEach(cleanup);

const row = (status, label, count, amount) => ({ status, label, count, amount });
const peso = value => `₱${value.toLocaleString('en-US')}`;

it('shows the paid share, hides unused refund rows and draws only statuses with money', () => {
  const { container } = render(<PaymentBreakdown format={peso} rows={[
    row('paid', 'Paid', 1, 300), row('pending', 'Pending', 0, 0), row('unpaid', 'Unpaid', 13, 8700), row('refunded', 'Refunded', 0, 0),
  ]} />);
  expect(screen.getByText('paid of ₱9,000 booked')).toBeTruthy();
  expect(screen.getByText('3% paid')).toBeTruthy();
  expect(screen.getAllByRole('listitem').map(item => item.querySelector('div > span').textContent)).toEqual(['Paid', 'Pending', 'Unpaid']);
  expect(container.querySelectorAll('.payment-bar > span')).toHaveLength(2);
});

it('does not round a tiny share to nothing or an almost full one to everything, and survives an empty month', () => {
  const view = render(<PaymentBreakdown format={peso} rows={[row('paid', 'Paid', 1, 9999), row('unpaid', 'Unpaid', 1, 1), row('pending', 'Pending', 0, 0)]} />);
  expect(screen.getByText('>99% paid')).toBeTruthy();
  expect(screen.getByText('<1%')).toBeTruthy();
  view.rerender(<PaymentBreakdown format={peso} rows={['paid', 'pending', 'unpaid'].map(status => row(status, status, 0, 0))} />);
  expect(screen.getByText('0% paid')).toBeTruthy();
});
