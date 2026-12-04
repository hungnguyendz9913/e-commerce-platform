import React from 'react';
import { fireEvent, render } from '@testing-library/react';
import { renderToString } from 'react-dom/server.node';
import LoginForm from '../src/components/auth/login-form';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }),
}));

it('disables server-rendered login controls until hydration attaches handlers', () => {
  const container = document.createElement('div');
  container.innerHTML = renderToString(<LoginForm />);
  document.body.append(container);
  try {
    const email = container.querySelector<HTMLInputElement>('#login-email');
    const password =
      container.querySelector<HTMLInputElement>('#login-password');
    const submit = container.querySelector<HTMLButtonElement>(
      'button[type="submit"]',
    );
    if (!email || !password || !submit)
      throw new Error('Login controls are missing');
    expect(email.disabled).toBe(true);
    expect(password.disabled).toBe(true);
    expect(submit.disabled).toBe(true);
    expect(submit.classList.contains('disabled:bg-blue-700')).toBe(true);

    render(<LoginForm />, { container, hydrate: true });
    expect(email.disabled).toBe(false);
    expect(password.disabled).toBe(false);
    expect(submit.disabled).toBe(false);
    fireEvent.change(email, { target: { value: 'user@shopvn.com' } });
    fireEvent.change(password, { target: { value: 'Password1' } });
    expect(email.value).toBe('user@shopvn.com');
    expect(password.value).toBe('Password1');
  } finally {
    container.remove();
  }
});
