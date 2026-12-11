import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

import ForgotPasswordPage from '../../src/app/auth/forgetPwd/page';
import ResetPasswordPage from '../../src/app/auth/forgetPwd_1/page';
import { API_ENDPOINTS } from '../../src/constants';

const mockPush = jest.fn();
const mockReplace = jest.fn();
let mockSearchParams = new URLSearchParams();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  useSearchParams: () => mockSearchParams,
}));

jest.mock('../../src/contexts/UserContext', () => ({
  useUser: () => ({ isAuthenticated: false }),
}));

jest.mock('../../src/lib/api', () => ({
  api: jest.fn(),
}));

const { api } = require('../../src/lib/api');

describe('Forgot password flow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    mockSearchParams = new URLSearchParams();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('validates email on submit and focuses the field on error', () => {
    render(<ForgotPasswordPage />);

    const emailInput = screen.getByLabelText(/Email address/i);
    fireEvent.click(screen.getByRole('button', { name: /Send reset link/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(/valid email/i);
    expect(emailInput).toHaveAttribute('aria-invalid', 'true');
    expect(emailInput).toHaveFocus();
    expect(api).not.toHaveBeenCalled();
  });

  it('submits reset request and redirects without exposing email in the URL', async () => {
    api.mockResolvedValueOnce({ success: true, token: null, uid: null });

    render(<ForgotPasswordPage />);
    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: 'jane@example.com' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Send reset link/i }));
    });

    expect(api).toHaveBeenCalledWith(
      API_ENDPOINTS.AUTH.PASSWORD_RESET_REQUEST,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ email: 'jane@example.com' }),
      })
    );

    expect(screen.getByRole('status')).toHaveTextContent(/If an account exists/i);

    act(() => {
      jest.advanceTimersByTime(1500);
    });
    expect(mockPush).toHaveBeenCalledWith('/auth/forgetPwd_1');
  });

  it('shows check-email view when no token or uid is provided', () => {
    render(<ResetPasswordPage />);
    expect(screen.getByText(/Check your email/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Back to sign in/i })).toHaveAttribute('href', '/auth/signin');
  });

  it('shows invalid-link state when only token or uid is present', () => {
    mockSearchParams = new URLSearchParams('token=only-token');
    render(<ResetPasswordPage />);
    expect(screen.getByRole('alert')).toHaveTextContent(/missing required parameters/i);
    expect(screen.getByRole('link', { name: /Request a new link/i })).toHaveAttribute('href', '/auth/forgetPwd');
  });

  it('validates password mismatch and resets password on valid submission', async () => {
    mockSearchParams = new URLSearchParams('token=tok-123&uid=uid-456');
    api.mockResolvedValue({ success: true, strength: { score: 3, label: 'good', feedback: { warning: '', suggestions: [] } } });

    render(<ResetPasswordPage />);

    const newPwd = screen.getByLabelText(/^New password$/i);
    const confirmPwd = screen.getByLabelText(/^Confirm password$/i);
    const toggleBtn = screen.getByRole('button', { name: /Show new password/i });

    expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(toggleBtn);
    expect(newPwd).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: /Hide new password/i })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.change(newPwd, { target: { value: 'StrongPass-2026!' } });
    fireEvent.change(confirmPwd, { target: { value: 'Different-2026!' } });
    fireEvent.click(screen.getByRole('button', { name: /Update password/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(/Passwords do not match/i);
    expect(confirmPwd).toHaveFocus();

    fireEvent.change(confirmPwd, { target: { value: 'StrongPass-2026!' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Update password/i }));
    });

    expect(api).toHaveBeenCalledWith(
      API_ENDPOINTS.AUTH.PASSWORD_RESET,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          token: 'tok-123',
          uid: 'uid-456',
          password: 'StrongPass-2026!',
          password_confirm: 'StrongPass-2026!',
        }),
      })
    );

    expect(screen.getByRole('status')).toHaveTextContent(/Password updated successfully/i);
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    expect(mockPush).toHaveBeenCalledWith('/auth/signin');
  });
});
