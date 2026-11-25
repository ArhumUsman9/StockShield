'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  KeyRound,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { apiRequest } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import {
  bootstrapSchema,
  loginSchema,
  registerSchema,
} from '@/lib/validation';
import { z } from 'zod';

type BootstrapValues = z.infer<typeof bootstrapSchema>;
type LoginValues = z.infer<typeof loginSchema>;
type RegisterValues = z.infer<typeof registerSchema>;

type AuthTab = 'login' | 'register' | 'reset';

export function AuthScreen() {
  const { bootstrapStatus, bootstrap, login, register } = useAuth();
  const needsBootstrap = bootstrapStatus?.needs_bootstrap ?? false;
  const [activeTab, setActiveTab] = useState<AuthTab>('login');
  const [serverError, setServerError] = useState<string | null>(null);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [devResetToken, setDevResetToken] = useState<string | null>(null);
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [resetBusy, setResetBusy] = useState(false);

  const bootstrapForm = useForm<BootstrapValues>({
    resolver: zodResolver(bootstrapSchema),
    defaultValues: {
      organization_name: 'StockShield Cold-Chain Logistics',
      full_name: 'Sarah Mercer',
      email: 'admin@stockshield.io',
      password: '',
      load_sample_data: true,
    },
  });

  const loginForm = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  const registerForm = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      organization_name: '',
      full_name: '',
      email: '',
      password: '',
      load_sample_data: false,
    },
  });

  const onBootstrapSubmit = async (values: BootstrapValues) => {
    setServerError(null);
    try {
      await bootstrap(values);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Bootstrap failed.');
    }
  };

  const onLoginSubmit = async (values: LoginValues) => {
    setServerError(null);
    try {
      await login(values.email, values.password);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Sign in failed.');
    }
  };

  const onRegisterSubmit = async (values: RegisterValues) => {
    setServerError(null);
    try {
      await register(values);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Registration failed.');
    }
  };

  const handleResetRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setResetMessage(null);
    setResetBusy(true);
    try {
      const res = await apiRequest<{ message: string; dev_reset_token?: string }>(
        '/auth/password-reset/request',
        { method: 'POST', body: { email: resetEmail } }
      );
      setResetMessage(res.message);
      if (res.dev_reset_token) {
        setDevResetToken(res.dev_reset_token);
        setResetCode(res.dev_reset_token);
      }
      setResetStep('confirm');
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to request reset.');
    } finally {
      setResetBusy(false);
    }
  };

  const handleResetConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setResetMessage(null);
    setResetBusy(true);
    try {
      const res = await apiRequest<{ message: string }>('/auth/password-reset/confirm', {
        method: 'POST',
        body: {
          email: resetEmail,
          reset_token: resetCode,
          new_password: newPassword,
        },
      });
      setResetMessage(res.message);
      setActiveTab('login');
      loginForm.setValue('email', resetEmail);
      setResetStep('request');
      setDevResetToken(null);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Reset confirmation failed.');
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col lg:flex-row">
      {/* Left Enterprise Showcase Rail */}
      <div className="bg-[#101828] text-white lg:w-[440px] xl:w-[480px] shrink-0 p-8 lg:p-10 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-[#1E293B]">
        <div>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-[6px] bg-[#2563EB] text-white shadow-sm">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="text-[18px] font-bold tracking-[-0.01em] text-white">
                StockShield
              </div>
              <div className="text-[12px] font-medium text-[#94A3B8]">
                Protect Your Inventory. Prevent Your Losses.
              </div>
            </div>
          </div>

          <h1 className="mt-10 text-[26px] font-bold leading-8 tracking-[-0.02em] text-white">
            Enterprise Inventory Telemetry &amp; Loss Prevention
          </h1>
          <p className="mt-3 text-[14px] leading-relaxed text-[#CBD5E1]">
            Monitor multi-store stock levels, enforce FEFO shelf-life controls, intercept suspicious adjustments, and maintain immutable audit trails backed by PostgreSQL &amp; FastAPI.
          </p>

          <div className="mt-8 space-y-3.5 text-[13px] text-[#CBD5E1]">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-[#60A5FA] shrink-0 mt-0.5" aria-hidden="true" />
              <span>5-tier shelf-life monitoring with automated batch quarantine</span>
            </div>
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-[#60A5FA] shrink-0 mt-0.5" aria-hidden="true" />
              <span>Explainable anomaly risk scoring &amp; manager approval gates</span>
            </div>
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-[#60A5FA] shrink-0 mt-0.5" aria-hidden="true" />
              <span>Cutoff-snapshot cycle counts, PDF/CSV exports, &amp; RBAC isolation</span>
            </div>
          </div>
        </div>

        <div className="mt-10 rounded-[6px] border border-white/10 bg-[#172338] p-4 text-[12px] text-[#CBD5E1]">
          <div className="font-semibold text-white">
            Auth Mode: {bootstrapStatus?.cognito_enabled ? 'Amazon Cognito + Hybrid JWT' : 'Local JWT (Cognito-Ready)'}
          </div>
          <p className="mt-1 text-[#94A3B8]">
            Sessions are held strictly in memory with server-side RBAC enforcement across all endpoints.
          </p>
        </div>
      </div>

      {/* Right Authentication / First-Run Bootstrap Panel */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-[460px] rounded-lg border border-[#E2E8F0] bg-white p-6 sm:p-8 shadow-[0_1px_2px_0_rgba(16,24,40,0.04)]">
          {needsBootstrap ? (
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#DBEAFE] bg-[#EFF6FF] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#1E40AF]">
                <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>First-Run Initialization</span>
              </div>
              <h2 className="mt-3 text-[20px] font-bold text-[#0B1C30]">
                Initialize Organization &amp; Super Admin
              </h2>
              <p className="mt-1 text-[13px] text-[#64748B]">
                No administrator exists yet. Create your organization&apos;s primary Super Admin account to launch StockShield.
              </p>

              {serverError && (
                <div className="mt-4 flex items-center gap-2 rounded-[6px] border border-[#FECACA] bg-[#FEE2E2] px-3 py-2.5 text-[12px] font-medium text-[#991B1B]">
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{serverError}</span>
                </div>
              )}

              <form onSubmit={bootstrapForm.handleSubmit(onBootstrapSubmit)} className="mt-5 space-y-4">
                <div>
                  <label htmlFor="boot-org" className="block text-[12px] font-semibold text-[#0B1C30]">
                    Organization Name
                  </label>
                  <input
                    id="boot-org"
                    type="text"
                    {...bootstrapForm.register('organization_name')}
                    className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-3 text-[13px] text-[#0B1C30] focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
                  />
                  {bootstrapForm.formState.errors.organization_name && (
                    <p className="mt-1 text-[11px] text-[#DC2626]">
                      {bootstrapForm.formState.errors.organization_name.message}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="boot-name" className="block text-[12px] font-semibold text-[#0B1C30]">
                      Super Admin Name
                    </label>
                    <input
                      id="boot-name"
                      type="text"
                      {...bootstrapForm.register('full_name')}
                      className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-3 text-[13px] text-[#0B1C30] focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
                    />
                    {bootstrapForm.formState.errors.full_name && (
                      <p className="mt-1 text-[11px] text-[#DC2626]">
                        {bootstrapForm.formState.errors.full_name.message}
                      </p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="boot-email" className="block text-[12px] font-semibold text-[#0B1C30]">
                      Work Email
                    </label>
                    <input
                      id="boot-email"
                      type="email"
                      {...bootstrapForm.register('email')}
                      className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-3 text-[13px] text-[#0B1C30] focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
                    />
                    {bootstrapForm.formState.errors.email && (
                      <p className="mt-1 text-[11px] text-[#DC2626]">
                        {bootstrapForm.formState.errors.email.message}
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <label htmlFor="boot-password" className="block text-[12px] font-semibold text-[#0B1C30]">
                    Password (min 8 characters)
                  </label>
                  <input
                    id="boot-password"
                    type="password"
                    placeholder="Enter a strong password"
                    {...bootstrapForm.register('password')}
                    className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-3 text-[13px] text-[#0B1C30] focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
                  />
                  {bootstrapForm.formState.errors.password && (
                    <p className="mt-1 text-[11px] text-[#DC2626]">
                      {bootstrapForm.formState.errors.password.message}
                    </p>
                  )}
                </div>

                <label className="flex items-start gap-2.5 rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    {...bootstrapForm.register('load_sample_data')}
                    className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1] text-[#2563EB] focus:ring-[#2563EB]"
                  />
                  <span className="text-[12px] text-[#434655]">
                    <strong className="block font-semibold text-[#0B1C30]">
                      Load sample multi-store cold-chain inventory dataset
                    </strong>
                    Includes 4 stores, 5 SKUs, 6 expiry-tiered batches, sample anomaly alerts, and role accounts (`manager@`, `staff@`, `auditor@stockshield.io`).
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={bootstrapForm.formState.isSubmitting}
                  className="inline-flex h-[40px] w-full items-center justify-center gap-2 rounded-[6px] bg-[#2563EB] px-4 text-[13px] font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
                >
                  <span>
                    {bootstrapForm.formState.isSubmitting
                      ? 'Initializing Workspace...'
                      : 'Initialize Workspace & Sign In'}
                  </span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </form>
            </div>
          ) : (
            <div>
              {/* Standard Sign In / Register Org / Password Reset Tabs */}
              <div className="flex items-center gap-1 rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] p-1">
                {(
                  [
                    { id: 'login', label: 'Sign In' },
                    { id: 'register', label: 'New Organization' },
                    { id: 'reset', label: 'Reset Password' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      setServerError(null);
                    }}
                    className={`flex-1 rounded-[4px] py-1.5 text-[12px] font-semibold transition-colors ${
                      activeTab === tab.id
                        ? 'bg-white text-[#0B1C30] shadow-xs border border-[#E2E8F0]'
                        : 'text-[#64748B] hover:text-[#0B1C30]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {serverError && (
                <div className="mt-4 flex items-center gap-2 rounded-[6px] border border-[#FECACA] bg-[#FEE2E2] px-3 py-2.5 text-[12px] font-medium text-[#991B1B]">
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{serverError}</span>
                </div>
              )}

              {resetMessage && (
                <div className="mt-4 flex items-center gap-2 rounded-[6px] border border-[#BBF7D0] bg-[#DCFCE7] px-3 py-2.5 text-[12px] font-medium text-[#166534]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{resetMessage}</span>
                </div>
              )}

              {activeTab === 'login' && (
                <form onSubmit={loginForm.handleSubmit(onLoginSubmit)} className="mt-5 space-y-4">
                  <div>
                    <h2 className="text-[19px] font-bold text-[#0B1C30]">Sign in to StockShield</h2>
                    <p className="mt-0.5 text-[12px] text-[#64748B]">
                      Authenticate with your organization credentials
                    </p>
                  </div>

                  <div>
                    <label htmlFor="login-email" className="block text-[12px] font-semibold text-[#0B1C30]">
                      Email Address
                    </label>
                    <input
                      id="login-email"
                      type="email"
                      placeholder="name@company.com"
                      {...loginForm.register('email')}
                      className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-3 text-[13px] text-[#0B1C30] focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
                    />
                    {loginForm.formState.errors.email && (
                      <p className="mt-1 text-[11px] text-[#DC2626]">
                        {loginForm.formState.errors.email.message}
                      </p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="login-password" className="block text-[12px] font-semibold text-[#0B1C30]">
                      Password
                    </label>
                    <input
                      id="login-password"
                      type="password"
                      placeholder="Enter password"
                      {...loginForm.register('password')}
                      className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-3 text-[13px] text-[#0B1C30] focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
                    />
                    {loginForm.formState.errors.password && (
                      <p className="mt-1 text-[11px] text-[#DC2626]">
                        {loginForm.formState.errors.password.message}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={loginForm.formState.isSubmitting}
                    className="inline-flex h-[40px] w-full items-center justify-center gap-2 rounded-[6px] bg-[#2563EB] px-4 text-[13px] font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
                  >
                    <Lock className="h-4 w-4" aria-hidden="true" />
                    <span>{loginForm.formState.isSubmitting ? 'Signing In...' : 'Sign In'}</span>
                  </button>
                </form>
              )}

              {activeTab === 'register' && (
                <form onSubmit={registerForm.handleSubmit(onRegisterSubmit)} className="mt-5 space-y-4">
                  <div>
                    <h2 className="text-[19px] font-bold text-[#0B1C30]">Create New Organization</h2>
                    <p className="mt-0.5 text-[12px] text-[#64748B]">
                      Provision an isolated tenant workspace with Super Admin privileges
                    </p>
                  </div>

                  <div>
                    <label htmlFor="reg-org" className="block text-[12px] font-semibold text-[#0B1C30]">
                      Organization Name
                    </label>
                    <input
                      id="reg-org"
                      type="text"
                      {...registerForm.register('organization_name')}
                      className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-3 text-[13px] text-[#0B1C30] focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
                    />
                    {registerForm.formState.errors.organization_name && (
                      <p className="mt-1 text-[11px] text-[#DC2626]">
                        {registerForm.formState.errors.organization_name.message}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="reg-name" className="block text-[12px] font-semibold text-[#0B1C30]">
                        Full Name
                      </label>
                      <input
                        id="reg-name"
                        type="text"
                        {...registerForm.register('full_name')}
                        className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-3 text-[13px] text-[#0B1C30] focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
                      />
                    </div>
                    <div>
                      <label htmlFor="reg-email" className="block text-[12px] font-semibold text-[#0B1C30]">
                        Email
                      </label>
                      <input
                        id="reg-email"
                        type="email"
                        {...registerForm.register('email')}
                        className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-3 text-[13px] text-[#0B1C30] focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="reg-password" className="block text-[12px] font-semibold text-[#0B1C30]">
                      Password (min 8 chars)
                    </label>
                    <input
                      id="reg-password"
                      type="password"
                      {...registerForm.register('password')}
                      className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-3 text-[13px] text-[#0B1C30] focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
                    />
                  </div>

                  <label className="flex items-center gap-2 text-[12px] text-[#434655] cursor-pointer">
                    <input
                      type="checkbox"
                      {...registerForm.register('load_sample_data')}
                      className="h-4 w-4 rounded border-[#CBD5E1] text-[#2563EB]"
                    />
                    <span>Populate with starter sample warehouse &amp; product catalog</span>
                  </label>

                  <button
                    type="submit"
                    disabled={registerForm.formState.isSubmitting}
                    className="inline-flex h-[40px] w-full items-center justify-center gap-2 rounded-[6px] bg-[#2563EB] px-4 text-[13px] font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
                  >
                    <span>{registerForm.formState.isSubmitting ? 'Provisioning...' : 'Create Organization'}</span>
                  </button>
                </form>
              )}

              {activeTab === 'reset' && (
                <div className="mt-5 space-y-4">
                  <div>
                    <h2 className="text-[19px] font-bold text-[#0B1C30]">Reset Account Password</h2>
                    <p className="mt-0.5 text-[12px] text-[#64748B]">
                      Request a time-limited verification token to set a new password
                    </p>
                  </div>

                  {resetStep === 'request' ? (
                    <form onSubmit={handleResetRequest} className="space-y-4">
                      <div>
                        <label htmlFor="reset-email" className="block text-[12px] font-semibold text-[#0B1C30]">
                          Account Email
                        </label>
                        <input
                          id="reset-email"
                          type="email"
                          required
                          value={resetEmail}
                          onChange={(e) => setResetEmail(e.target.value)}
                          placeholder="user@company.com"
                          className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-3 text-[13px] text-[#0B1C30] focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={resetBusy}
                        className="inline-flex h-[40px] w-full items-center justify-center gap-2 rounded-[6px] bg-[#2563EB] px-4 text-[13px] font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
                      >
                        <KeyRound className="h-4 w-4" aria-hidden="true" />
                        <span>{resetBusy ? 'Issuing Token...' : 'Request Reset Token'}</span>
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleResetConfirm} className="space-y-4">
                      {devResetToken && (
                        <div className="rounded-[6px] border border-[#DBEAFE] bg-[#EFF6FF] p-3 text-[12px] text-[#1E40AF]">
                          Local dev reset token issued:{' '}
                          <code className="font-mono font-bold">{devResetToken}</code>
                        </div>
                      )}
                      <div>
                        <label htmlFor="reset-code" className="block text-[12px] font-semibold text-[#0B1C30]">
                          Reset Verification Token
                        </label>
                        <input
                          id="reset-code"
                          type="text"
                          required
                          value={resetCode}
                          onChange={(e) => setResetCode(e.target.value)}
                          className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-3 font-mono text-[13px] text-[#0B1C30] focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
                        />
                      </div>
                      <div>
                        <label htmlFor="reset-new-pw" className="block text-[12px] font-semibold text-[#0B1C30]">
                          New Password (min 8 chars)
                        </label>
                        <input
                          id="reset-new-pw"
                          type="password"
                          required
                          minLength={8}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-3 text-[13px] text-[#0B1C30] focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={resetBusy}
                        className="inline-flex h-[40px] w-full items-center justify-center gap-2 rounded-[6px] bg-[#2563EB] px-4 text-[13px] font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
                      >
                        <span>{resetBusy ? 'Updating Password...' : 'Confirm Password Reset'}</span>
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
