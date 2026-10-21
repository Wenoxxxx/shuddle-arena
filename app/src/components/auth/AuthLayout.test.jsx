import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Login from '../../pages/auth/Login';
import SignUp from '../../pages/auth/SignUp';

afterEach(() => { cleanup(); localStorage.clear(); document.documentElement.classList.remove('dark'); });

describe('auth route switching', () => {
  it('uses saved dark preference and can switch back to light', () => {
    localStorage.setItem('shuddle-theme', 'dark');
    const { container } = render(<MemoryRouter><Login /></MemoryRouter>);
    expect(container.querySelector('.auth-page').getAttribute('data-theme')).toBe('dark');
    fireEvent.click(screen.getByRole('button', { name: 'Switch to light mode' }));
    expect(container.querySelector('.auth-page').getAttribute('data-theme')).toBe('light');
    expect(localStorage.getItem('shuddle-theme')).toBe('light');
  });

  it('switches between login and both signup steps without submitting a form', () => {
    render(
      <MemoryRouter initialEntries={['/auth/login']}>
        <Routes>
          <Route path="/auth/login" element={<Login />} />
          <Route path="/auth/signup" element={<SignUp />} />
        </Routes>
      </MemoryRouter>,
    );

    for (let iteration = 0; iteration < 2; iteration++) {
      expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeTruthy();
      fireEvent.click(screen.getByRole('link', { name: 'Create account' }));
      expect(screen.getByRole('radiogroup', { name: 'Account role' })).toBeTruthy();
      fireEvent.click(screen.getByRole('radio', { name: /Player/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
      expect(screen.getByRole('heading', { name: 'Create account' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Create account' }).disabled).toBe(true);
      fireEvent.click(screen.getByRole('link', { name: 'Sign in' }));
      expect(screen.getByLabelText('Email address').value).toBe('');
      expect(screen.getByRole('button', { name: 'Sign in' }).disabled).toBe(true);
    }
  });
});
