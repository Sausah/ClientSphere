import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import LoginPage from '@/app/login/page';
import { AuthProvider } from '@/lib/auth-context';

function renderWithProviders(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>{ui}</AuthProvider>
    </QueryClientProvider>
  );
}

describe('LoginPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

  it('renders login form and all 5 demo role presets', () => {
    renderWithProviders(<LoginPage />);
    expect(screen.getByText('Sign in to your workspace')).toBeInTheDocument();
    expect(screen.getByText('Admin')).toBeInTheDocument();
    expect(screen.getByText('Sales Manager')).toBeInTheDocument();
    expect(screen.getByText('Sales Rep')).toBeInTheDocument();
    expect(screen.getByText('Marketing')).toBeInTheDocument();
    expect(screen.getByText('Support')).toBeInTheDocument();
  });

  it('populates email when a demo role button is clicked and shows error on invalid credentials', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: false,
          error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      )
    );

    renderWithProviders(<LoginPage />);
    fireEvent.click(screen.getByText('admin@acme.clientsphere.local'));
    const emailInput = screen.getByLabelText('Work Email') as HTMLInputElement;
    expect(emailInput.value).toBe('admin@acme.clientsphere.local');

    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'WrongPassword123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Invalid email or password');
    });
  });
});
