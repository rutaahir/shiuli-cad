import React, { useState, useEffect } from 'react';
import { api } from '../../services/api';
import { StaffManagerAccount } from '../../types';
import {
  ShieldCheck,
  UserPlus,
  Search,
  RefreshCw,
  Loader2,
  CheckCircle2,
  XCircle,
  Edit2,
  Trash2,
  Eye,
  EyeOff,
  KeyRound,
  Copy,
  Check,
  X,
  AlertCircle,
  Power,
  Lock,
  UserCheck,
} from 'lucide-react';

export const AdminStaffManagersModule: React.FC = () => {
  const [managers, setManagers] = useState<StaffManagerAccount[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'disabled'>('all');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Create / Edit Modal State
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingManager, setEditingManager] = useState<StaffManagerAccount | null>(null);
  const [usernameInput, setUsernameInput] = useState<string>('');
  const [passwordInput, setPasswordInput] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [firstNameInput, setFirstNameInput] = useState<string>('');
  const [lastNameInput, setLastNameInput] = useState<string>('');
  const [emailInput, setEmailInput] = useState<string>('');
  const [phoneInput, setPhoneInput] = useState<string>('');
  const [isActiveInput, setIsActiveInput] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Toggling / Deleting State
  const [busyId, setBusyId] = useState<number | null>(null);
  const [deletingTarget, setDeletingTarget] = useState<StaffManagerAccount | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [worksheetManager, setWorksheetManager] = useState<StaffManagerRecord | null>(null);

  // Newly created credentials quick-copy banner
  const [createdCreds, setCreatedCreds] = useState<{ username: string; password: string } | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 4000);
  };

  const fetchManagers = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await api.getStaffManagers();
      setManagers(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load Staff Manager accounts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchManagers();
  }, []);

  const openCreateModal = () => {
    setEditingManager(null);
    setUsernameInput('');
    setPasswordInput('');
    setShowPassword(true);
    setFirstNameInput('');
    setLastNameInput('');
    setEmailInput('');
    setPhoneInput('');
    setIsActiveInput(true);
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (mgr: StaffManagerAccount) => {
    setEditingManager(mgr);
    setUsernameInput(mgr.username || '');
    setPasswordInput('');
    setShowPassword(false);
    setFirstNameInput(mgr.first_name || '');
    setLastNameInput(mgr.last_name || '');
    setEmailInput(mgr.email || '');
    setPhoneInput(mgr.phone_number || '');
    setIsActiveInput(Boolean(mgr.is_active));
    setFormError(null);
    setIsModalOpen(true);
  };

  const generatePassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789@#';
    let pwd = 'Mgr@';
    for (let i = 0; i < 6; i++) {
      pwd += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setPasswordInput(pwd);
    setShowPassword(true);
  };

  const handleCopy = (val: string, key: string) => {
    navigator.clipboard.writeText(val);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanUsername = usernameInput.trim();
    if (!cleanUsername) {
      setFormError('Login ID (Username) is required.');
      return;
    }
    if (!editingManager && passwordInput.trim().length < 6) {
      setFormError('Password must be at least 6 characters.');
      return;
    }
    if (editingManager && passwordInput.trim() && passwordInput.trim().length < 6) {
      setFormError('New password must be at least 6 characters.');
      return;
    }

    setIsSaving(true);
    try {
      if (editingManager) {
        const payload: any = {
          username: cleanUsername,
          first_name: firstNameInput.trim(),
          last_name: lastNameInput.trim(),
          email: emailInput.trim(),
          phone_number: phoneInput.trim(),
          is_active: isActiveInput,
        };
        if (passwordInput.trim()) {
          payload.password = passwordInput.trim();
        }
        const updated = await api.updateStaffManager(editingManager.id, payload);
        setManagers((prev) => prev.map((m) => (m.id === editingManager.id ? updated : m)));
        showToast(`Updated Staff Manager "${updated.username}".`);
        if (passwordInput.trim()) {
          setCreatedCreds({ username: updated.username, password: passwordInput.trim() });
        }
      } else {
        const created = await api.createStaffManager({
          username: cleanUsername,
          password: passwordInput.trim(),
          first_name: firstNameInput.trim(),
          last_name: lastNameInput.trim(),
          email: emailInput.trim() || undefined,
          phone_number: phoneInput.trim() || undefined,
          is_active: isActiveInput,
        });
        setManagers((prev) => [created, ...prev]);
        setCreatedCreds({ username: created.username, password: passwordInput.trim() });
        showToast(`Staff Manager "${created.username}" created successfully.`);
      }
      setIsModalOpen(false);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save Staff Manager account.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (mgr: StaffManagerAccount) => {
    setBusyId(mgr.id);
    try {
      const res = await api.toggleStaffManagerActive(mgr.id);
      setManagers((prev) =>
        prev.map((m) => (m.id === mgr.id ? { ...m, is_active: Boolean(res.is_active) } : m))
      );
      showToast(res.message || `Updated status for "${mgr.username}".`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to toggle Staff Manager status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingTarget) return;
    setBusyId(deletingTarget.id);
    try {
      await api.deleteStaffManager(deletingTarget.id);
      setManagers((prev) => prev.filter((m) => m.id !== deletingTarget.id));
      showToast(`Staff Manager "${deletingTarget.username}" deleted.`);
      setDeletingTarget(null);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to delete Staff Manager.');
    } finally {
      setBusyId(null);
    }
  };

  const filteredManagers = managers.filter((m) => {
    if (statusFilter === 'active' && !m.is_active) return false;
    if (statusFilter === 'disabled' && m.is_active) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const fullName = `${m.first_name || ''} ${m.last_name || ''}`.toLowerCase();
    return (
      (m.username || '').toLowerCase().includes(q) ||
      fullName.includes(q) ||
      (m.email || '').toLowerCase().includes(q) ||
      (m.phone_number || '').toLowerCase().includes(q)
    );
  });

  const activeCount = managers.filter((m) => m.is_active).length;
  const disabledCount = managers.length - activeCount;

  return (
    <div className="space-y-5">
      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-3 rounded-2xl bg-[#17345C] text-[#FFF9F0] border border-[#D4AF37] shadow-2xl flex items-center gap-2 text-xs font-mono">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-[#E8D7B7] shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-serif text-xl sm:text-2xl font-bold text-[#17243B] tracking-tight">
              Management Staff Panel
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-amber-50 border border-[#E8D7B7] text-[#B88732]">
              Admin Control
            </span>
          </div>
          <p className="text-xs text-[#6B7280] mt-1">
            Create, activate, disable, reset passwords, or remove <strong>Staff Manager</strong> accounts. Staff Managers access File Modifications, Design Approvals, Custom Requests, Contact Inquiries, and Work Deadlines &amp; SLA (without customer contact details, pricing/quotations, or WhatsApp actions).
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={fetchManagers}
            disabled={loading}
            className="p-2.5 rounded-xl bg-[#FFF9F0] border border-[#E8D7B7] hover:border-[#B88732] text-[#17345C] cursor-pointer"
            title="Refresh list"
          >
            <RefreshCw className={`w-4 h-4 text-[#B88732] ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="btn-gold-luxury px-4 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-2 shadow-sm cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Create Staff Manager</span>
          </button>
        </div>
      </div>

      {/* Created/Updated Credentials Banner */}
      {createdCreds && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="space-y-1">
            <div className="font-bold text-emerald-950 flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 text-emerald-700" />
              <span>Staff Manager Login Credentials Ready</span>
            </div>
            <div className="font-mono text-emerald-900 flex flex-wrap items-center gap-3">
              <span>
                Login ID: <strong>{createdCreds.username}</strong>
              </span>
              <span>
                Password: <strong>{createdCreds.password}</strong>
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                handleCopy(
                  `Staff Manager Login\nLogin ID: ${createdCreds.username}\nPassword: ${createdCreds.password}`,
                  'creds-banner'
                )
              }
              className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold flex items-center gap-1.5 cursor-pointer"
            >
              {copiedId === 'creds-banner' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedId === 'creds-banner' ? 'Copied' : 'Copy Credentials'}</span>
            </button>
            <button
              type="button"
              onClick={() => setCreatedCreds(null)}
              className="p-1.5 rounded-lg text-emerald-800 hover:bg-emerald-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* KPI Strip + Permissions Overview */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-[#E8D7B7] shadow-2xs">
          <div className="text-[10px] font-mono uppercase text-[#6B7280] font-bold">Total Staff Managers</div>
          <div className="text-2xl font-serif font-bold text-[#17243B] mt-1">{managers.length}</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-emerald-200 shadow-2xs">
          <div className="text-[10px] font-mono uppercase text-emerald-700 font-bold">Active Access</div>
          <div className="text-2xl font-serif font-bold text-emerald-700 mt-1">{activeCount}</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-rose-200 shadow-2xs">
          <div className="text-[10px] font-mono uppercase text-rose-700 font-bold">Disabled / Blocked</div>
          <div className="text-2xl font-serif font-bold text-rose-700 mt-1">{disabledCount}</div>
        </div>
        <div className="bg-[#FFF9F0] p-4 rounded-2xl border border-[#E8D7B7] shadow-2xs space-y-1">
          <div className="text-[10px] font-mono uppercase text-[#B88732] font-bold flex items-center gap-1">
            <Lock className="w-3 h-3" /> Restricted Role Scope
          </div>
          <div className="text-[11px] text-[#17345C] leading-snug">
            5 modules only • Customer phone/email, pricing, quotes &amp; WhatsApp hidden.
          </div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="bg-white p-4 rounded-2xl border border-[#E8D7B7] shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl w-fit text-xs font-bold">
            {(['all', 'active', 'disabled'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`px-3 py-1.5 rounded-lg capitalize cursor-pointer transition-all ${
                  statusFilter === tab
                    ? 'bg-[#17345C] text-[#FFF9F0] shadow-xs'
                    : 'text-[#6B7280] hover:text-[#17243B]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name or login ID..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-[#FFFDF9] border border-[#E8D7B7] text-[#17243B] focus:outline-none focus:border-[#B88732]"
            />
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Table */}
        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#6B7280]">
            <Loader2 className="w-5 h-5 animate-spin text-[#B88732]" />
            <span>Loading Staff Managers...</span>
          </div>
        ) : filteredManagers.length === 0 ? (
          <div className="py-12 text-center space-y-2 text-xs text-[#6B7280]">
            <ShieldCheck className="w-8 h-8 text-[#D9B66F] mx-auto opacity-70" />
            <p className="font-semibold text-[#17243B]">No Staff Manager accounts found</p>
            <p>Click "Create Staff Manager" above to issue a login ID and password.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E8D7B7] text-[10px] font-mono uppercase text-[#6B7280] bg-[#FFF9F0]">
                  <th className="py-3 px-3">Manager Name</th>
                  <th className="py-3 px-3">Login ID (Username)</th>
                  <th className="py-3 px-3">Contact (Optional)</th>
                  <th className="py-3 px-3">Assigned Worksheet</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Created</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8D7B7]/60">
                {filteredManagers.map((mgr) => {
                  const fullName = `${mgr.first_name || ''} ${mgr.last_name || ''}`.trim() || mgr.username;
                  const isBusy = busyId === mgr.id;
                  return (
                    <tr key={mgr.id} className="hover:bg-[#FFFDF9] transition-colors">
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-[#17345C] text-[#F5E7A3] font-serif font-bold text-xs flex items-center justify-center shrink-0">
                            {fullName.slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <div className="font-bold text-[#17243B]">{fullName}</div>
                            <div className="text-[10px] font-mono text-[#B88732]">Staff Manager</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5 font-mono font-bold text-[#17345C]">
                          <span>{mgr.username}</span>
                          <button
                            type="button"
                            onClick={() => handleCopy(mgr.username, `u-${mgr.id}`)}
                            className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-[#17345C] cursor-pointer"
                            title="Copy Login ID"
                          >
                            {copiedId === `u-${mgr.id}` ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-[#6B7280] font-mono text-[11px]">
                        <div>{mgr.email || '—'}</div>
                        {mgr.phone_number && <div className="text-[10px]">{mgr.phone_number}</div>}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-mono font-bold text-[10px]">
                            {(mgr as any).active_orders_count ?? 0} Active
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono font-bold text-[10px]">
                            {(mgr as any).completed_orders_count ?? 0} Done
                          </span>
                          <button
                            type="button"
                            onClick={() => setWorksheetManager(mgr)}
                            className="px-2 py-0.5 rounded-lg bg-[#17345C] text-[#F5E7A3] font-mono font-bold text-[10px] hover:bg-[#0B1330] cursor-pointer"
                          >
                            Worksheet
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        {mgr.is_active ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono font-bold text-[10px]">
                            <CheckCircle2 className="w-3 h-3" /> Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-mono font-bold text-[10px]">
                            <XCircle className="w-3 h-3" /> Disabled
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-[#6B7280] font-mono text-[11px]">
                        {mgr.date_joined
                          ? new Date(mgr.date_joined).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })
                          : '—'}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleActive(mgr)}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 border transition-colors cursor-pointer disabled:opacity-50 ${
                              mgr.is_active
                                ? 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                                : 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                            }`}
                            title={mgr.is_active ? 'Disable account login' : 'Activate account login'}
                          >
                            {isBusy ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Power className="w-3 h-3" />
                            )}
                            <span>{mgr.is_active ? 'Disable' : 'Activate'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditModal(mgr)}
                            className="p-1.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 cursor-pointer"
                            title="Edit details or reset password"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeletingTarget(mgr)}
                            className="p-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 cursor-pointer"
                            title="Delete Staff Manager"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="bg-white border border-[#E8D7B7] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E8D7B7] pb-3">
              <div className="flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-[#B88732]" />
                <h3 className="font-serif text-lg font-bold text-[#17243B]">
                  {editingManager ? `Edit "${editingManager.username}"` : 'Create Staff Manager'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-lg text-[#6B7280] hover:text-[#17243B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#17243B] mb-1">First Name</label>
                  <input
                    type="text"
                    value={firstNameInput}
                    onChange={(e) => setFirstNameInput(e.target.value)}
                    placeholder="e.g. Rohan"
                    className="w-full px-3 py-2 rounded-xl border border-[#E8D7B7] bg-[#FFFDF9] focus:outline-none focus:border-[#B88732]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#17243B] mb-1">Last Name</label>
                  <input
                    type="text"
                    value={lastNameInput}
                    onChange={(e) => setLastNameInput(e.target.value)}
                    placeholder="e.g. Mehta"
                    className="w-full px-3 py-2 rounded-xl border border-[#E8D7B7] bg-[#FFFDF9] focus:outline-none focus:border-[#B88732]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#17243B] mb-1">Login ID (Username) *</label>
                <input
                  type="text"
                  required
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="e.g. manager_rohan"
                  className="w-full px-3 py-2 rounded-xl border border-[#E8D7B7] bg-[#FFFDF9] font-mono focus:outline-none focus:border-[#B88732]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-[#17243B]">
                    {editingManager ? 'New Password (leave blank to keep current)' : 'Password *'}
                  </label>
                  <button
                    type="button"
                    onClick={generatePassword}
                    className="text-[11px] font-bold text-[#B88732] hover:underline cursor-pointer"
                  >
                    Generate Password
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required={!editingManager}
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder={editingManager ? 'Enter new password (optional)' : 'Minimum 6 characters'}
                    className="w-full px-3 py-2 pr-9 rounded-xl border border-[#E8D7B7] bg-[#FFFDF9] font-mono focus:outline-none focus:border-[#B88732]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-2.5 text-[#6B7280] hover:text-[#17243B] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#17243B] mb-1">Email (Optional)</label>
                  <input
                    type="email"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="manager@shiulicad.com"
                    className="w-full px-3 py-2 rounded-xl border border-[#E8D7B7] bg-[#FFFDF9] focus:outline-none focus:border-[#B88732]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#17243B] mb-1">Phone (Optional)</label>
                  <input
                    type="text"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="+91 ..."
                    className="w-full px-3 py-2 rounded-xl border border-[#E8D7B7] bg-[#FFFDF9] focus:outline-none focus:border-[#B88732]"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 p-2.5 rounded-xl bg-[#FFF9F0] border border-[#E8D7B7] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActiveInput}
                  onChange={(e) => setIsActiveInput(e.target.checked)}
                  className="accent-[#B88732]"
                />
                <span className="font-semibold text-[#17345C]">
                  Account Active (can log in immediately)
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#E8D7B7] text-[#6B7280] font-bold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="btn-gold-luxury px-5 py-2 rounded-xl font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{editingManager ? 'Save Changes' : 'Create Account'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setDeletingTarget(null)}
        >
          <div
            className="bg-white border border-rose-200 rounded-2xl max-w-sm w-full p-6 shadow-2xl space-y-4 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-serif text-lg font-bold text-rose-800">Delete Staff Manager?</h3>
            <p className="text-[#6B7280]">
              This will permanently remove <strong>{deletingTarget.username}</strong> and revoke portal access. This action cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#E8D7B7] text-[#6B7280] font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === deletingTarget.id}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {busyId === deletingTarget.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Delete Permanently</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Staff Manager Worksheet Modal */}
      {worksheetManager && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setWorksheetManager(null)}
        >
          <div
            className="bg-white rounded-2xl border border-[#E8D7B7] shadow-2xl max-w-2xl w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E8D7B7] pb-3">
              <div>
                <h3 className="font-serif text-lg font-bold text-[#17243B]">
                  {(`${worksheetManager.first_name || ''} ${worksheetManager.last_name || ''}`.trim() || worksheetManager.username)} — Work Sheet
                </h3>
                <p className="text-xs text-[#6B7280] font-mono">
                  Active: {(worksheetManager as any).active_orders_count ?? 0} • Completed: {(worksheetManager as any).completed_orders_count ?? 0}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWorksheetManager(null)}
                className="px-3 py-1 rounded-lg bg-[#FAF8F5] border border-[#E8D7B7] text-xs font-bold text-[#17243B] cursor-pointer"
              >
                Close
              </button>
            </div>

            {Array.isArray((worksheetManager as any).assigned_orders) && (worksheetManager as any).assigned_orders.length > 0 ? (
              <div className="divide-y divide-[#E8D7B7]/70 border border-[#E8D7B7] rounded-xl overflow-hidden">
                {(worksheetManager as any).assigned_orders.map((wo: any) => (
                  <div key={wo.id} className="p-3 flex items-center justify-between gap-3 text-xs bg-white hover:bg-[#FFFDF9]">
                    <div>
                      <div className="font-bold text-[#17243B]">{wo.title}</div>
                      <div className="text-[10px] font-mono text-[#6B7280]">
                        ORD-{wo.id} • v{wo.current_version || 1} • Assigned {wo.created_at ? new Date(wo.created_at).toLocaleDateString() : ''}
                      </div>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#FAF8F5] border border-[#E8D7B7] font-mono font-bold text-[10px] uppercase text-[#17345C]">
                      {String(wo.status || '').replace(/_/g, ' ')}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#6B7280] text-center py-8">
                No orders have been directly assigned to this Staff Manager yet.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
