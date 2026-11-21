import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import HeroHeadline, { HEADLINE_INTERVAL_MS } from './HeroHeadline';

beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); });

const visible = () => screen.getByRole('heading', { level: 2 }).querySelector('[aria-hidden="false"]').textContent;
const tick = () => act(() => { vi.advanceTimersByTime(HEADLINE_INTERVAL_MS); });

describe('hero headline rotation', () => {
  it('loops through every message and wraps back to the first', () => {
    render(<HeroHeadline />);
    expect(visible()).toBe('Your court is waiting.');
    tick();
    expect(visible()).toBe('Every match scored live.');
    tick();
    expect(visible()).toBe('Keep your courts busy.');
    tick();
    expect(visible()).toBe('Your court is waiting.');
  });
});
