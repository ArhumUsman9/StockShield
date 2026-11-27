'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  AlertTriangle,
  Building2,
  KeyRound,
  Settings,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  OrgSettingsRecord,
  StoreRecord,
  UserProfile,
  UserRole,
} from '@/lib/api-types';
import {
  orgSettingsSchema,
  storeCreateSchema,
  userCreateSchema,
} from '@/lib/validation';
import { StatusBadge } from './status-badge';

type OrgSettingsValues = z.infer<typeof orgSettingsSchema>;
type StoreCreateValues = z.infer<typeof storeCreateSchema>;
type UserCreateValues = z.infer<typeof userCreateSchema>;

interface SettingsViewProps {
  currentUser: UserProfile;
  settings: OrgSettingsRecord;
  stores: StoreRecord[];
  users: UserProfile[];
  canManageOrg: boolean;
  canViewTeam: boolean;
  onUpdateSettings: (payload: OrgSettingsValues) => Promise<void>;
  onCreateStore: (payload: StoreCreateValues) => Promise<void>;
  onCreateUser: (payload: UserCreateValues) => Promise<void>;
  onToggleUserActive: (userId: string, isActive: boolean) => Promise<void>;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
}

export function SettingsView({
  currentUser,
  settings,
  stores,
  users,
  canManageOrg,
  canViewTeam,
  onUpdateSettings,
  onCreateStore,
  onCreateUser,
  onToggleUserActive,
  onChangePassword,
}: SettingsViewProps) {
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');

  const settingsForm = useForm<z.input<typeof orgSettingsSchema>, unknown, OrgSettingsValues>({
    resolver: zodResolver(orgSettingsSchema),
    values: {
      name: settings.name,
      safe_min_days: settings.safe_min_days,
      upcoming_min_days: settings.upcoming_min_days,
      warning_min_days: settings.warning_min_days,
      critical_min_days: settings.critical_min_days,
      workday_start_hour: settings.workday_start_hour,
      workday_end_hour: settings.workday_end_hour,
      large_reduction_threshold_pct: settings.large_reduction_threshold_pct,
      notify_email_enabled: settings.notify_email_enabled,
      notify_sns_enabled: settings.notify_sns_enabled,
    },
  });

  const storeForm = useForm<z.input<typeof storeCreateSchema>, unknown, StoreCreateValues>({
    resolver: zodResolver(storeCreateSchema),
    defaultValues: { code: '', name: '', region: '', address: '' },
  });

  const userForm = useForm<z.input<typeof userCreateSchema>, unknown, UserCreateValues>({
    resolver: zodResolver(userCreateSchema),
    defaultValues: {
      email: '',
      full_name: '',
      password: '',
      role: 'inventory_staff',
      store_id: '',
    },
  });

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div className="flex items-center gap-2 rounded-[6px] border border-[#FECACA] bg-[#FEE2E2] px-4 py-3 text-[13px] font-medium text-[#991B1B]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Organization & Detection Policy */}
      <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 shadow-[0_1px_2px_0_rgba(16,24,40,0.04)]">
        <div className="flex items-center gap-2 border-b border-[#E2E8F0] pb-3.5">
          <Settings className="h-4 w-4 text-[#2563EB]" />
          <h2 className="text-[15px] font-semibold text-[#0B1C30]">
            Organization Detection Thresholds &amp; Notification Policy
          </h2>
        </div>

        <form
          onSubmit={settingsForm.handleSubmit(async (vals) => {
            setErrorMsg(null);
            try {
              await onUpdateSettings(vals);
            } catch (err) {
              setErrorMsg(err instanceof Error ? err.message : 'Unable to save settings.');
            }
          })}
          className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3 lg:grid-cols-4"
        >
          <div className="sm:col-span-2">
            <label className="block text-[12px] font-medium text-[#434655]">Organization Name</label>
            <input
              disabled={!canManageOrg}
              {...settingsForm.register('name')}
              className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px] disabled:bg-[#F8FAFC]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#434655]">
              Approval Gate Threshold (%)
            </label>
            <input
              type="number"
              disabled={!canManageOrg}
              {...settingsForm.register('large_reduction_threshold_pct')}
              className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[13px] disabled:bg-[#F8FAFC]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#434655]">
              Safe Tier Min Days
            </label>
            <input
              type="number"
              disabled={!canManageOrg}
              {...settingsForm.register('safe_min_days')}
              className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[13px] disabled:bg-[#F8FAFC]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#434655]">
              Upcoming Tier Min Days
            </label>
            <input
              type="number"
              disabled={!canManageOrg}
              {...settingsForm.register('upcoming_min_days')}
              className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[13px] disabled:bg-[#F8FAFC]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#434655]">
              Warning Tier Min Days
            </label>
            <input
              type="number"
              disabled={!canManageOrg}
              {...settingsForm.register('warning_min_days')}
              className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[13px] disabled:bg-[#F8FAFC]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#434655]">
              Critical Tier Min Days
            </label>
            <input
              type="number"
              disabled={!canManageOrg}
              {...settingsForm.register('critical_min_days')}
              className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[13px] disabled:bg-[#F8FAFC]"
            />
          </div>
          <div className="flex items-end gap-4">
            <label className="flex items-center gap-2 text-[12px] font-medium text-[#0B1C30]">
              <input
                type="checkbox"
                disabled={!canManageOrg}
                {...settingsForm.register('notify_sns_enabled')}
                className="h-4 w-4 rounded border-[#CBD5E1]"
              />
              <span>SNS Alerts</span>
            </label>
            <label className="flex items-center gap-2 text-[12px] font-medium text-[#0B1C30]">
              <input
                type="checkbox"
                disabled={!canManageOrg}
                {...settingsForm.register('notify_email_enabled')}
                className="h-4 w-4 rounded border-[#CBD5E1]"
              />
              <span>Email Alerts</span>
            </label>
          </div>
          {canManageOrg && (
            <div className="sm:col-span-3 lg:col-span-4 flex justify-end pt-2 border-t border-[#F1F5F9]">
              <button
                type="submit"
                disabled={settingsForm.formState.isSubmitting}
                className="h-[38px] rounded-[6px] bg-[#2563EB] px-4 text-[13px] font-semibold text-white hover:bg-[#1D4ED8]"
              >
                Save Organization Thresholds
              </button>
            </div>
          )}
        </form>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Stores / Facilities */}
        <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 shadow-[0_1px_2px_0_rgba(16,24,40,0.04)] space-y-4">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[#2563EB]" />
            <h2 className="text-[15px] font-semibold text-[#0B1C30]">
              Facilities &amp; Warehouses ({stores.length})
            </h2>
          </div>

          {canManageOrg && (
            <form
              onSubmit={storeForm.handleSubmit(async (vals) => {
                setErrorMsg(null);
                try {
                  await onCreateStore(vals);
                  storeForm.reset();
                } catch (err) {
                  setErrorMsg(err instanceof Error ? err.message : 'Unable to create facility.');
                }
              })}
              className="grid grid-cols-1 gap-2.5 sm:grid-cols-4"
            >
              <input
                placeholder="Code (ST-05)"
                {...storeForm.register('code')}
                className="h-[36px] rounded-[6px] border border-[#CBD5E1] px-2.5 font-mono text-[12px]"
              />
              <input
                placeholder="Facility name"
                {...storeForm.register('name')}
                className="sm:col-span-2 h-[36px] rounded-[6px] border border-[#CBD5E1] px-2.5 text-[12px]"
              />
              <button
                type="submit"
                className="h-[36px] rounded-[6px] bg-[#101828] px-3 text-[12px] font-semibold text-white hover:bg-[#1E293B]"
              >
                Add Store
              </button>
            </form>
          )}

          <div className="divide-y divide-[#F1F5F9] border-t border-[#E2E8F0]">
            {stores.map((s) => (
              <div key={s.id} className="flex items-center justify-between py-2.5 text-[13px]">
                <div>
                  <span className="font-mono font-semibold text-[#0B1C30]">{s.code}</span> ·{' '}
                  <span className="font-medium text-[#0B1C30]">{s.name}</span>
                  <div className="text-[11px] text-[#64748B]">
                    {s.region || 'Global'} {s.address ? `· ${s.address}` : ''}
                  </div>
                </div>
                <StatusBadge tone="safe" icon="check" label="Active" />
              </div>
            ))}
          </div>
        </section>

        {/* Account Security & Password */}
        <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 shadow-[0_1px_2px_0_rgba(16,24,40,0.04)] space-y-4">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#2563EB]" />
            <h2 className="text-[15px] font-semibold text-[#0B1C30]">
              My Account &amp; Security ({currentUser.email})
            </h2>
          </div>

          {currentUser.role === 'guest' ? (
            <div className="rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-[12px] text-[#434655]">
              Guest Preview accounts have strictly read-only access. Sign in with a role account to update profile or security settings.
            </div>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setErrorMsg(null);
                try {
                  await onChangePassword(curPw, newPw);
                  setCurPw('');
                  setNewPw('');
                } catch (err) {
                  setErrorMsg(err instanceof Error ? err.message : 'Password change failed.');
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-[12px] font-medium text-[#434655]">
                  Current Password
                </label>
                <input
                  type="password"
                  required
                  value={curPw}
                  onChange={(e) => setCurPw(e.target.value)}
                  className="mt-1 h-[36px] w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#434655]">
                  New Password (min 8 chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  className="mt-1 h-[36px] w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                />
              </div>
              <button
                type="submit"
                className="h-[36px] rounded-[6px] bg-[#2563EB] px-4 text-[12px] font-semibold text-white hover:bg-[#1D4ED8]"
              >
                Update Password
              </button>
            </form>
          )}
        </section>
      </div>

      {/* Team Members & RBAC */}
      {canViewTeam && (
        <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 shadow-[0_1px_2px_0_rgba(16,24,40,0.04)] space-y-4">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#2563EB]" />
            <h2 className="text-[15px] font-semibold text-[#0B1C30]">
              Team Members &amp; Role-Based Access Control ({users.length})
            </h2>
          </div>

          {canManageOrg && (
            <form
              onSubmit={userForm.handleSubmit(async (vals) => {
                setErrorMsg(null);
                try {
                  await onCreateUser(vals);
                  userForm.reset();
                } catch (err) {
                  setErrorMsg(err instanceof Error ? err.message : 'Unable to provision user.');
                }
              })}
              className="grid grid-cols-1 gap-2.5 md:grid-cols-6 rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] p-3"
            >
              <input
                placeholder="Full name"
                {...userForm.register('full_name')}
                className="h-[36px] rounded-[6px] border border-[#CBD5E1] bg-white px-2.5 text-[12px]"
              />
              <input
                type="email"
                placeholder="Work email"
                {...userForm.register('email')}
                className="h-[36px] rounded-[6px] border border-[#CBD5E1] bg-white px-2.5 text-[12px]"
              />
              <input
                type="password"
                placeholder="Temp password (8+ chars)"
                {...userForm.register('password')}
                className="h-[36px] rounded-[6px] border border-[#CBD5E1] bg-white px-2.5 text-[12px]"
              />
              <select
                {...userForm.register('role')}
                className="h-[36px] rounded-[6px] border border-[#CBD5E1] bg-white px-2.5 text-[12px]"
              >
                <option value="inventory_staff">Inventory Staff</option>
                <option value="manager">Manager</option>
                <option value="auditor">Auditor</option>
                <option value="guest">Guest (Read-Only)</option>
                {currentUser.role === 'super_admin' && (
                  <option value="super_admin">Super Admin</option>
                )}
              </select>
              <select
                {...userForm.register('store_id')}
                className="h-[36px] rounded-[6px] border border-[#CBD5E1] bg-white px-2.5 text-[12px]"
              >
                <option value="">All Organization Stores</option>
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="inline-flex h-[36px] items-center justify-center gap-1.5 rounded-[6px] bg-[#2563EB] px-3 text-[12px] font-semibold text-white hover:bg-[#1D4ED8]"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Add User</span>
              </button>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="h-10 border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                  <th className="px-4 py-2.5">User</th>
                  <th className="px-3 py-2.5">Role</th>
                  <th className="px-3 py-2.5">Assigned Store</th>
                  <th className="px-3 py-2.5">Status</th>
                  {canManageOrg && <th className="px-4 py-2.5 text-right">Access</th>}
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const store = stores.find((s) => s.id === u.store_id);
                  const roleLabel: Record<UserRole, string> = {
                    super_admin: 'Super Admin',
                    manager: 'Manager',
                    inventory_staff: 'Inventory Staff',
                    auditor: 'Auditor',
                    guest: 'Guest (Read-Only)',
                  };
                  return (
                    <tr key={u.id} className="h-11 border-b border-[#F1F5F9] last:border-b-0">
                      <td className="px-4 py-2.5">
                        <div className="text-[13px] font-semibold text-[#0B1C30]">{u.full_name}</div>
                        <div className="font-mono text-[11px] text-[#64748B]">{u.email}</div>
                      </td>
                      <td className="px-3 py-2.5 text-[12px] font-medium text-[#0B1C30]">
                        {roleLabel[u.role]}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[12px] text-[#434655]">
                        {store ? `${store.code} · ${store.name}` : 'Organization-Wide'}
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge
                          tone={u.is_active ? 'safe' : 'danger'}
                          icon={u.is_active ? 'check' : 'lock'}
                          label={u.is_active ? 'Active' : 'Suspended'}
                        />
                      </td>
                      {canManageOrg && (
                        <td className="px-4 py-2.5 text-right">
                          {u.id !== currentUser.id && (
                            <button
                              type="button"
                              onClick={() => onToggleUserActive(u.id, !u.is_active)}
                              className="inline-flex h-7 items-center rounded-[4px] border border-[#CBD5E1] bg-white px-2.5 text-[11px] font-semibold text-[#0B1C30] hover:bg-[#F8FAFC]"
                            >
                              {u.is_active ? 'Suspend' : 'Reactivate'}
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
