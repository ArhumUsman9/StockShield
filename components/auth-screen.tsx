'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { z } from 'zod';
import { apiRequest } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import type { UserRole } from '@/lib/api-types';
import {
  bootstrapSchema,
  loginSchema,
  registerSchema,
} from '@/lib/validation';

type BootstrapValues = z.infer<typeof bootstrapSchema>;
type LoginValues = z.infer<typeof loginSchema>;
type RegisterValues = z.infer<typeof registerSchema>;

type AuthTab = 'login' | 'register' | 'reset';

interface TestAccountPreset {
  role: UserRole;
  roleLabel: string;
  email: string;
  password: string;
  scope: string;
  badgeClass: string;
}

const DEMO_PASSWORD = 'StockShield#2026';

const TEST_ACCOUNTS: TestAccountPreset[] = [
  {
    role: 'super_admin',
    roleLabel: 'Super Admin',
    email: 'admin@stockshield.io',
    password: DEMO_PASSWORD,
    scope: 'Full workspace, users, security, approvals & stock control',
    badgeClass: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]',
  },
  {
    role: 'manager',
    roleLabel: 'Manager',
    email: 'manager@stockshield.io',
    password: DEMO_PASSWORD,
    scope: 'Approvals, catalog, stores, exports & team management',
    badgeClass: 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]',
  },
  {
    role: 'inventory_staff',
    roleLabel: 'Inventory Staff',
    email: 'staff@stockshield.io',
    password: DEMO_PASSWORD,
    scope: 'Scoped to ST-01: stock in/out, adjustments & cycle counts',
    badgeClass: 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]',
  },
  {
    role: 'auditor',
    roleLabel: 'Auditor',
    email: 'auditor@stockshield.io',
    password: DEMO_PASSWORD,
    scope: 'Audit logs, SNS logs, alert investigation & CSV/PDF exports',
    badgeClass: 'border-[#DDD6FE] bg-[#F5F3FF] text-[#6D28D9]',
  },
  {
    role: 'guest',
    roleLabel: 'Guest (Read-Only)',
    email: 'guest@stockshield.io',
    password: DEMO_PASSWORD,
    scope: 'View all feature screens only; all edits & exports blocked',
    badgeClass: 'border-[#CBD5E1] bg-[#F8FAFC] text-[#475569]',
  },
];

export function AuthScreen() {
  const { bootstrapStatus, bootstrap, login, loginAsGuest, register } = useAuth();
  const needsBootstrap = bootstrapStatus?.needs_bootstrap ?? false;
  const guestPreviewEnabled = bootstrapStatus?.guest_preview_enabled ?? true;

  const [activeTab, setActiveTab] = useState<AuthTab>('login');
  const [serverError, setServerError] = useState<string | null>(null);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [devResetToken, setDevResetToken] = useState<string | null>(null);
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [resetBusy, setResetBusy] = useState(false);

  const [guestBusy, setGuestBusy] = useState(false);
  const [quickDemoBusy, setQuickDemoBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [showBootPassword, setShowBootPassword] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showResetPassword, setShowResetPassword] = useState(false);

  const bootstrapForm = useForm<BootstrapValues>({
    resolver: zodResolver(bootstrapSchema),
    defaultValues: {
      organization_name: 'StockShield Cold-Chain Logistics',
      full_name: 'Sarah Mercer',
      email: 'admin@stockshield.io',
      password: DEMO_PASSWORD,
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
      setServerError(err instanceof Error ? err.message : 'Workspace initialization failed.');
    }
  };

  const handleQuickDemoBootstrap = async () => {
    setServerError(null);
    setQuickDemoBusy(true);
    try {
      await bootstrap({
        organization_name: 'StockShield Cold-Chain Logistics',
        full_name: 'Sarah Mercer',
        email: 'admin@stockshield.io',
        password: DEMO_PASSWORD,
        load_sample_data: true,
      });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Demo workspace setup failed.');
    } finally {
      setQuickDemoBusy(false);
    }
  };

  const handleGuestPreview = async () => {
    setServerError(null);
    setGuestBusy(true);
    try {
      await loginAsGuest();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to start guest preview.');
    } finally {
      setGuestBusy(false);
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

  const handleFillPreset = (account: TestAccountPreset) => {
    setServerError(null);
    setActiveTab('login');
    loginForm.setValue('email', account.email, { shouldValidate: true });
    loginForm.setValue('password', account.password, { shouldValidate: true });
  };

  const handleCopyText = async (key: string, text: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        setCopiedKey(key);
        window.setTimeout(() => {
          setCopiedKey((prev) => (prev === key ? null : prev));
        }, 1800);
      } catch {
        // Ignore clipboard denial in restricted iframe contexts
      }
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
      <aside className="relative overflow-hidden bg-[#101828] text-white lg:w-[460px] xl:w-[500px] shrink-0 p-8 lg:p-10 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-[#1E293B]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-25 bg-[radial-gradient(circle_at_top_right,#2563EB_0%,transparent_55%)]"
        />

        <div className="relative">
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

          <h1 className="mt-9 text-[26px] font-bold leading-8 tracking-[-0.02em] text-white">
            Enterprise Inventory Telemetry &amp; Loss Prevention
          </h1>
          <p className="mt-3 text-[14px] leading-relaxed text-[#CBD5E1]">
            Monitor multi-store stock levels, enforce FEFO shelf-life controls, intercept suspicious adjustments, and maintain immutable audit trails backed by PostgreSQL &amp; FastAPI.
          </p>

          <div className="mt-7 space-y-3 text-[13px] text-[#CBD5E1]">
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

          {/* Role Access Matrix Summary */}
          <div className="mt-8 rounded-lg border border-white/10 bg-[#152036]/90 p-4">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.06em] text-[#93C5FD]">
              <span>Role-Based Access Tiers</span>
              <span>Server-Enforced RBAC</span>
            </div>
            <div className="mt-3 space-y-2 text-[12px]">
              <div className="flex items-center justify-between gap-2 text-[#E2E8F0]">
                <span className="font-semibold text-white">Super Admin / Manager</span>
                <span className="font-mono text-[11px] text-[#94A3B8]">Full Ops + Approvals</span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[#E2E8F0]">
                <span className="font-semibold text-white">Inventory Staff</span>
                <span className="font-mono text-[11px] text-[#94A3B8]">ST-01 Store Movements</span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[#E2E8F0]">
                <span className="font-semibold text-white">Auditor</span>
                <span className="font-mono text-[11px] text-[#94A3B8]">Audit Logs + Exports</span>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2 text-[#93C5FD]">
                <span className="font-semibold">Guest Preview</span>
                <span className="font-mono text-[11px]">Feature Inspection Only</span>
              </div>
            </div>
          </div>
        </div>

        <div className="relative mt-8 rounded-[6px] border border-white/10 bg-[#172338] p-4 text-[12px] text-[#CBD5E1]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-white">
              Auth Mode:{' '}
              {bootstrapStatus?.cognito_enabled
                ? 'Amazon Cognito + Hybrid JWT'
                : 'Local JWT (Cognito-Ready)'}
            </span>
            <span className="rounded-[4px] border border-[#3B82F6]/40 bg-[#2563EB]/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#93C5FD]">
              HS256 + Rate Limit
            </span>
          </div>
          <p className="mt-1.5 text-[#94A3B8]">
            Access tokens live strictly in memory with brute-force lockout protection and tenant-scoped RBAC checks on every endpoint.
          </p>
        </div>
      </aside>

      {/* Right Authentication / Test Credentials / Guest Preview Panel */}
      <main className="flex-1 flex items-center justify-center p-5 sm:p-8 lg:p-10">
        <div className="w-full max-w-[540px] space-y-4">
          {/* Guest Read-Only Feature Preview Card (Always visible when enabled) */}
          {guestPreviewEnabled && (
            <section className="rounded-lg border border-[#BFDBFE] bg-gradient-to-r from-[#EFF6FF] to-white p-4 shadow-[0_1px_2px_0_rgba(16,24,40,0.04)]">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#1E3A8A]">
                    <Eye className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                    <span>Guest Feature Preview (Strictly Read-Only)</span>
                  </div>
                  <p className="mt-1 text-[12px] leading-snug text-[#475569]">
                    Explore all StockShield screens—KPI telemetry, FEFO expiry tiers, anomaly alerts, and cycle counts—with zero edit, export, or admin permissions.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleGuestPreview}
                  disabled={guestBusy}
                  className="inline-flex h-[38px] shrink-0 items-center justify-center gap-2 rounded-[6px] border border-[#2563EB] bg-white px-3.5 text-[12px] font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE]/50 disabled:opacity-60 whitespace-nowrap"
                >
                  {guestBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{guestBusy ? 'Opening...' : 'Continue as Guest'}</span>
                </button>
              </div>
            </section>
          )}

          {/* Main Auth Card */}
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-6 sm:p-7 shadow-[0_1px_2px_0_rgba(16,24,40,0.04)]">
            {needsBootstrap ? (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#DBEAFE] bg-[#EFF6FF] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#1E40AF]">
                    <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>First-Run Initialization</span>
                  </div>
                  <span className="font-mono text-[11px] text-[#64748B]">
                    Sample workspace ready
                  </span>
                </div>

                <h2 className="mt-3 text-[20px] font-bold text-[#0B1C30]">
                  Initialize Workspace &amp; Super Admin
                </h2>
                <p className="mt-1 text-[13px] text-[#64748B]">
                  No organization exists yet. Launch the pre-configured cold-chain sample workspace or customize your Super Admin credentials below.
                </p>

                {serverError && (
                  <div className="mt-4 flex items-center gap-2 rounded-[6px] border border-[#FECACA] bg-[#FEE2E2] px-3 py-2.5 text-[12px] font-medium text-[#991B1B]">
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{serverError}</span>
                  </div>
                )}

                {/* 1-Click Demo Admin Launch */}
                <div className="mt-4 rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="text-[12px]">
                      <div className="font-semibold text-[#0B1C30]">
                        Quick Test Workspace (Recommended)
                      </div>
                      <div className="mt-0.5 text-[#64748B]">
                        Seeds 4 facilities, 5 SKUs, expiry alerts &amp; 5 role accounts (
                        <code className="font-mono text-[#0B1C30]">admin@stockshield.io</code>).
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleQuickDemoBootstrap}
                      disabled={quickDemoBusy || bootstrapForm.formState.isSubmitting}
                      className="inline-flex h-[36px] shrink-0 items-center justify-center gap-1.5 rounded-[6px] bg-[#101828] px-3.5 text-[12px] font-semibold text-white hover:bg-[#1E293B] disabled:opacity-60 whitespace-nowrap"
                    >
                      {quickDemoBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5 text-[#60A5FA]" aria-hidden="true" />
                      )}
                      <span>{quickDemoBusy ? 'Provisioning...' : 'Launch Demo Admin'}</span>
                    </button>
                  </div>
                </div>

                <div className="my-5 flex items-center gap-3">
                  <div className="h-px flex-1 bg-[#E2E8F0]" />
                  <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#94A3B8]">
                    Or Customize Setup
                  </span>
                  <div className="h-px flex-1 bg-[#E2E8F0]" />
                </div>

                <form onSubmit={bootstrapForm.handleSubmit(onBootstrapSubmit)} className="space-y-4">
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
                    <div className="relative mt-1">
                      <input
                        id="boot-password"
                        type={showBootPassword ? 'text' : 'password'}
                        placeholder="Enter a strong password"
                        {...bootstrapForm.register('password')}
                        className="h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white pl-3 pr-10 text-[13px] text-[#0B1C30] focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowBootPassword((v) => !v)}
                        aria-label={showBootPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0B1C30]"
                      >
                        {showBootPassword ? (
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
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
                      Seeds 4 stores, 5 SKUs, 6 expiry-tiered batches, anomaly alerts, plus{' '}
                      <code className="font-mono text-[#0B1C30]">manager@</code>,{' '}
                      <code className="font-mono text-[#0B1C30]">staff@</code>,{' '}
                      <code className="font-mono text-[#0B1C30]">auditor@</code> &amp;{' '}
                      <code className="font-mono text-[#0B1C30]">guest@stockshield.io</code>.
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={bootstrapForm.formState.isSubmitting || quickDemoBusy}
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
                        Authenticate with your role account or pick a test account below
                      </p>
                    </div>

                    <div>
                      <label htmlFor="login-email" className="block text-[12px] font-semibold text-[#0B1C30]">
                        Email Address
                      </label>
                      <input
                        id="login-email"
                        type="email"
                        autoComplete="email"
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
                      <div className="flex items-center justify-between">
                        <label htmlFor="login-password" className="block text-[12px] font-semibold text-[#0B1C30]">
                          Password
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('reset');
                            setServerError(null);
                          }}
                          className="text-[11px] font-semibold text-[#2563EB] hover:text-[#1D4ED8]"
                        >
                          Forgot password?
                        </button>
                      </div>
                      <div className="relative mt-1">
                        <input
                          id="login-password"
                          type={showLoginPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          placeholder="Enter password"
                          {...loginForm.register('password')}
                          className="h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white pl-3 pr-10 text-[13px] text-[#0B1C30] focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowLoginPassword((v) => !v)}
                          aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0B1C30]"
                        >
                          {showLoginPassword ? (
                            <EyeOff className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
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
                      {loginForm.formState.isSubmitting ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Lock className="h-4 w-4" aria-hidden="true" />
                      )}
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
                        {registerForm.formState.errors.full_name && (
                          <p className="mt-1 text-[11px] text-[#DC2626]">
                            {registerForm.formState.errors.full_name.message}
                          </p>
                        )}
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
                        {registerForm.formState.errors.email && (
                          <p className="mt-1 text-[11px] text-[#DC2626]">
                            {registerForm.formState.errors.email.message}
                          </p>
                        )}
                      </div>
                    </div>

                    <div>
                      <label htmlFor="reg-password" className="block text-[12px] font-semibold text-[#0B1C30]">
                        Password (min 8 chars)
                      </label>
                      <div className="relative mt-1">
                        <input
                          id="reg-password"
                          type={showRegPassword ? 'text' : 'password'}
                          {...registerForm.register('password')}
                          className="h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white pl-3 pr-10 text-[13px] text-[#0B1C30] focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowRegPassword((v) => !v)}
                          aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0B1C30]"
                        >
                          {showRegPassword ? (
                            <EyeOff className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                      {registerForm.formState.errors.password && (
                        <p className="mt-1 text-[11px] text-[#DC2626]">
                          {registerForm.formState.errors.password.message}
                        </p>
                      )}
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
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-[19px] font-bold text-[#0B1C30]">Reset Account Password</h2>
                        <p className="mt-0.5 text-[12px] text-[#64748B]">
                          Request a time-limited verification token to set a new password
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('login');
                          setServerError(null);
                        }}
                        className="text-[12px] font-semibold text-[#2563EB] hover:text-[#1D4ED8]"
                      >
                        Back to Sign In
                      </button>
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
                          <div className="relative mt-1">
                            <input
                              id="reset-new-pw"
                              type={showResetPassword ? 'text' : 'password'}
                              required
                              minLength={8}
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              className="h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white pl-3 pr-10 text-[13px] text-[#0B1C30] focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
                            />
                            <button
                              type="button"
                              onClick={() => setShowResetPassword((v) => !v)}
                              aria-label={showResetPassword ? 'Hide password' : 'Show password'}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0B1C30]"
                            >
                              {showResetPassword ? (
                                <EyeOff className="h-4 w-4" aria-hidden="true" />
                              ) : (
                                <Eye className="h-4 w-4" aria-hidden="true" />
                              )}
                            </button>
                          </div>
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

          {/* Test Login Credentials Panel */}
          <section className="rounded-lg border border-[#E2E8F0] bg-white p-4 sm:p-5 shadow-[0_1px_2px_0_rgba(16,24,40,0.04)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                <h3 className="text-[13px] font-bold text-[#0B1C30]">
                  Test Credentials (Sample Workspace)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => handleCopyText('shared-pw', DEMO_PASSWORD)}
                className="inline-flex items-center gap-1.5 rounded-[5px] border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 font-mono text-[11px] font-medium text-[#0B1C30] hover:bg-[#F1F5F9]"
                title="Copy shared test password"
              >
                {copiedKey === 'shared-pw' ? (
                  <Check className="h-3 w-3 text-[#16A34A]" aria-hidden="true" />
                ) : (
                  <Copy className="h-3 w-3 text-[#64748B]" aria-hidden="true" />
                )}
                <span>Pass: {DEMO_PASSWORD}</span>
              </button>
            </div>

            <div className="mt-3 divide-y divide-[#F1F5F9]">
              {TEST_ACCOUNTS.map((acct) => (
                <div
                  key={acct.role}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-[4px] border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.04em] ${acct.badgeClass}`}
                      >
                        {acct.roleLabel}
                      </span>
                      <code className="font-mono text-[12px] font-medium text-[#0B1C30]">
                        {acct.email}
                      </code>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#64748B] truncate">
                      {acct.scope}
                    </p>
                  </div>

                  {!needsBootstrap && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          acct.role === 'guest' ? void handleGuestPreview() : handleFillPreset(acct)
                        }
                        className="inline-flex h-7 items-center rounded-[5px] border border-[#CBD5E1] bg-white px-2.5 text-[11px] font-semibold text-[#0B1C30] hover:border-[#2563EB] hover:text-[#2563EB]"
                      >
                        {acct.role === 'guest' ? 'Preview' : 'Fill'}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
