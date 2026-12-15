import React, { useState, useEffect } from 'react';
import { StaffEarningsRecord, StaffMember } from '../../types';
import { api } from '../../services/api';
import {
  Coins,
  CheckCircle2,
  Clock,
  FileText,
  Receipt,
  Printer,
  X,
  RefreshCw,
  Building2,
  Banknote,
  Smartphone,
  Download,
  Sparkles,
} from 'lucide-react';

interface StaffEarningsTabProps {
  staff: StaffMember;
  earnings: StaffEarningsRecord[];
  loading?: boolean;
  onRefresh?: () => void;
}

export const StaffEarningsTab: React.FC<StaffEarningsTabProps> = ({
  staff,
  earnings,
  loading = false,
  onRefresh,
}) => {
  const [selectedVoucher, setSelectedVoucher] = useState<StaffEarningsRecord | null>(null);
  const [walletSummary, setWalletSummary] = useState<any | null>(null);
  const [loadingWallet, setLoadingWallet] = useState<boolean>(false);
  const [showPayoutForm, setShowPayoutForm] = useState<boolean>(false);
  const [payoutAmount, setPayoutAmount] = useState<string>('');
  const [payoutMethod, setPayoutMethod] = useState<string>('bank_transfer');
  const [payoutDetails, setPayoutDetails] = useState<string>('');
  const [submittingPayout, setSubmittingPayout] = useState<boolean>(false);
  const [payoutMsg, setPayoutMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadWalletSummary = async () => {
    setLoadingWallet(true);
    try {
      const data = await api.getStaffWalletSummary(true);
      setWalletSummary(data);
    } catch {
      // ignore
    } finally {
      setLoadingWallet(false);
    }
  };

  useEffect(() => {
    loadWalletSummary();
  }, []);

  const handleRequestPayoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(payoutAmount);
    if (!num || num <= 0) {
      setPayoutMsg({ type: 'error', text: 'Please enter a valid payout amount greater than $0.' });
      return;
    }
    setSubmittingPayout(true);
    setPayoutMsg(null);
    try {
      const res = await api.requestStaffPayout({
        amount: num,
        payment_method: payoutMethod,
        payout_details: payoutDetails.trim(),
      });
      setPayoutMsg({ type: 'success', text: res?.message || 'Payout request submitted to Admin.' });
      setPayoutAmount('');
      setPayoutDetails('');
      setShowPayoutForm(false);
      await loadWalletSummary();
    } catch (err: any) {
      setPayoutMsg({ type: 'error', text: err?.message || 'Failed to submit payout request.' });
    } finally {
      setSubmittingPayout(false);
    }
  };

  const round2 = (n: number) => Math.round(n * 100) / 100;

  // Dynamic Financial Calculations from Real Data
  const totalSettled = round2(earnings.reduce((acc, e) => {
    if (typeof e.amountPaid === 'number') {
      return acc + e.amountPaid;
    }
    return e.status === 'Settled' ? acc + e.amount : acc;
  }, 0));

  const totalPending = round2(earnings.reduce((acc, e) => {
    if (e.status === 'Settled') return acc;
    if (typeof e.balanceDue === 'number') return acc + e.balanceDue;
    return acc + Math.max(0, e.amount - (e.amountPaid || 0));
  }, 0));

  const totalLifetime = round2(earnings.reduce((acc, e) => acc + (e.amount || 0), 0)) || round2(staff.totalEarnings || 0);

  // Identify latest settled disbursement for note
  const settledRecords = earnings.filter((e) => e.status === 'Settled' || (e.amountPaid && e.amountPaid > 0));
  const latestSettled = settledRecords[0];

  const handleDownloadStatement = () => {
    if (earnings.length === 0) {
      alert('No settlement history available to export yet.');
      return;
    }

    const headers = 'Settlement ID,Order Number,Design Piece,Date,Total Payout (USD),Amount Paid (USD),Balance Due (USD),Status,Payment Method,Transaction Ref\n';
    const rows = earnings
      .map(
        (e) =>
          `"${e.id}","${e.orderNumber}","${e.title.replace(/"/g, '""')}","${e.completedDate}",${e.amount},${e.amountPaid ?? (e.status === 'Settled' ? e.amount : 0)},${e.balanceDue ?? 0},"${e.status}","${e.paymentMethod || 'bank_transfer'}","${e.settlementRef || 'N/A'}"`
      )
      .join('\n');

    const csvBlob = new Blob([headers + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(csvBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Shiuli_Craftsman_Payout_Statement_${staff.id || 'STF'}_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="w-full space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-[#E8D7B7] shadow-sm">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-[#FFF9F0] text-[#B88732] border border-[#E8D7B7] text-[10px] font-mono font-bold uppercase tracking-widest shadow-2xs">
              Financial Atelier
            </span>
            <span className="text-xs text-[#6B7280] font-mono">• Real-time Payout Ledger</span>
          </div>
          <h1 className="font-serif text-2xl font-bold text-[#17243B] tracking-tight">
            Craftsman Earnings &amp; Payouts
          </h1>
          <p className="text-xs text-[#6B7280] max-w-2xl font-light">
            Live commission fees, completed milestone deliverables, and studio accounting disbursement records for {staff.name}.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {onRefresh && (
            <button
              onClick={() => {
                onRefresh();
                loadWalletSummary();
              }}
              disabled={loading || loadingWallet}
              className="p-2.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-600 transition-colors cursor-pointer shadow-2xs disabled:opacity-50"
              title="Refresh Live Settlements"
            >
              <RefreshCw className={`w-4 h-4 ${loading || loadingWallet ? 'animate-spin text-[#17345C]' : ''}`} />
            </button>
          )}

          <button
            onClick={handleDownloadStatement}
            className="btn-gold-luxury px-5 py-3 rounded-xl text-xs font-semibold uppercase tracking-wider shadow-md flex items-center justify-center gap-2 transition-all shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download Statement (CSV)</span>
          </button>
        </div>
      </div>

      {/* 3 Real-time Financial Metric Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Card 1: Lifetime Earnings */}
        <div className="p-5 rounded-2xl bg-white border border-[#E8D7B7] shadow-sm hover:border-[#C9A227]/40 transition-all space-y-2">
          <div className="flex items-center justify-between text-xs text-[#6B7280] font-mono font-semibold">
            <span>Lifetime Earnings</span>
            <Coins className="w-4 h-4 text-[#C9A227]" />
          </div>
          <div className="font-serif text-2xl font-bold text-[#17243B] font-mono">
            ${totalLifetime.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <p className="text-[10px] text-[#6B7280]">
            Based on {earnings.length} completed CAD commission{earnings.length === 1 ? '' : 's'}
          </p>
        </div>

        {/* Card 2: Settled Bank Credits */}
        <div className="p-5 rounded-2xl bg-white border border-emerald-200 shadow-sm hover:border-emerald-300 transition-all space-y-2">
          <div className="flex items-center justify-between text-xs text-emerald-700 font-mono font-semibold">
            <span>Settled Bank Credits</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="font-serif text-2xl font-bold text-emerald-700 font-mono">
            ${totalSettled.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <p className="text-[10px] text-emerald-600 truncate" title={latestSettled?.settlementRef ? `Ref: ${latestSettled.settlementRef}` : undefined}>
            {latestSettled
              ? latestSettled.paymentMethod === 'upi'
                ? `Direct UPI / QR Transfer ${latestSettled.settlementRef ? `(${latestSettled.settlementRef})` : ''}`
                : latestSettled.paymentMethod === 'cash'
                ? 'Studio Cash Voucher'
                : latestSettled.settlementRef
                ? `Credited via Bank Transfer (Ref: ${latestSettled.settlementRef})`
                : 'Credited via Direct Bank Transfer'
              : 'Direct studio bank settlement upon review'}
          </p>
        </div>

        {/* Card 3: Pending Settlement */}
        <div className="p-5 rounded-2xl bg-white border border-[#E8D7B7] shadow-sm hover:border-[#C9A227]/40 transition-all space-y-2">
          <div className="flex items-center justify-between text-xs text-amber-700 font-mono font-semibold">
            <span>Pending Settlement</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="font-serif text-2xl font-bold text-amber-700 font-mono">
            ${totalPending.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <p className="text-[10px] text-amber-600">
            {totalPending > 0 ? 'Disbursement queued for atelier accounting' : 'All completed commissions fully settled'}
          </p>
        </div>
      </div>

      {/* Staff Credit Wallet & Custom Payout Request Card */}
      <div className="bg-gradient-to-r from-[#09112B] via-[#12204D] to-[#09112B] text-white rounded-2xl border border-[#D4AF37]/50 p-6 shadow-xl space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#D4AF37] text-[#09112B] text-[10px] font-mono font-black uppercase tracking-wider">
                Staff Credit Wallet
              </span>
              <span className="text-[11px] font-mono text-[#F5E7A3]">
                Credited automatically when orders are approved
              </span>
            </div>
            <div className="flex items-baseline gap-4 pt-1 flex-wrap">
              <div>
                <div className="text-[11px] text-slate-300 font-mono">Available Credit</div>
                <div className="font-serif text-3xl font-bold text-[#F5E7A3] font-mono">
                  ${Number(walletSummary?.available_credit ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              </div>
              <div className="text-xs font-mono text-slate-300 space-y-0.5 border-l border-white/15 pl-4">
                <div>Total Credited: <strong className="text-emerald-300">${Number(walletSummary?.total_credited ?? 0).toFixed(2)}</strong></div>
                <div>Total Paid Out: <strong className="text-white">${Number(walletSummary?.total_paid_out ?? 0).toFixed(2)}</strong></div>
                {Number(walletSummary?.pending_requests_amount ?? 0) > 0 && (
                  <div>Pending Requests: <strong className="text-amber-300">${Number(walletSummary.pending_requests_amount).toFixed(2)}</strong></div>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={Number(walletSummary?.max_requestable ?? 0) <= 0}
              onClick={() => {
                setPayoutMsg(null);
                setPayoutAmount(String(walletSummary?.max_requestable ?? ''));
                setShowPayoutForm((prev) => !prev);
              }}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F5E7A3] text-[#09112B] font-bold text-xs uppercase tracking-wider shadow-lg hover:brightness-110 disabled:opacity-40 cursor-pointer flex items-center gap-2"
            >
              <Banknote className="w-4 h-4" />
              <span>{showPayoutForm ? 'Close Payout Form' : 'Request Payout'}</span>
            </button>
          </div>
        </div>

        {payoutMsg && (
          <div className={`p-3 rounded-xl text-xs border ${
            payoutMsg.type === 'success'
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/60 border-rose-500/40 text-rose-200'
          }`}>
            {payoutMsg.text}
          </div>
        )}

        {showPayoutForm && (
          <form onSubmit={handleRequestPayoutSubmit} className="pt-4 border-t border-white/15 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-mono text-[#F5E7A3] mb-1">
                Amount (Max ${Number(walletSummary?.max_requestable ?? 0).toFixed(2)}) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={Number(walletSummary?.max_requestable ?? 0)}
                required
                value={payoutAmount}
                onChange={(e) => setPayoutAmount(e.target.value)}
                placeholder="e.g. 50.00"
                className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/20 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-mono text-[#F5E7A3] mb-1">Payment Method</label>
              <select
                value={payoutMethod}
                onChange={(e) => setPayoutMethod(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/20 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
              >
                <option value="bank_transfer">Bank Transfer</option>
                <option value="upi">UPI / QR</option>
                <option value="cash">Studio Cash</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-mono text-[#F5E7A3] mb-1">UPI ID / Bank Note (Optional)</label>
              <input
                type="text"
                value={payoutDetails}
                onChange={(e) => setPayoutDetails(e.target.value)}
                placeholder="e.g. name@upi or account note"
                className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/20 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
            <button
              type="submit"
              disabled={submittingPayout}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs uppercase tracking-wider cursor-pointer"
            >
              {submittingPayout ? 'Submitting...' : 'Submit Request'}
            </button>
          </form>
        )}
      </div>

      {/* Payout Requests & Immutable Transaction History */}
      {walletSummary && (walletSummary.payout_requests?.length > 0 || walletSummary.transactions?.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Payout Requests */}
          <div className="bg-white rounded-2xl border border-[#E8D7B7] shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E8D7B7] bg-[#FFF9F0] flex items-center justify-between">
              <span className="font-bold text-xs text-[#17243B] uppercase tracking-wider">My Payout Requests</span>
              <span className="text-[11px] font-mono text-[#6B7280]">{walletSummary.payout_requests?.length || 0}</span>
            </div>
            <div className="divide-y divide-[#E8D7B7]/60 max-h-72 overflow-y-auto">
              {(walletSummary.payout_requests || []).length === 0 ? (
                <p className="p-5 text-xs text-slate-500 text-center">No payout requests submitted yet.</p>
              ) : (
                walletSummary.payout_requests.map((pr: any) => (
                  <div key={pr.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-bold text-[#17243B] font-mono">${Number(pr.amount).toFixed(2)} • <span className="uppercase">{pr.payment_method}</span></div>
                      <div className="text-[11px] text-slate-500">
                        {pr.created_at ? new Date(pr.created_at).toLocaleString() : ''}
                        {pr.transaction_ref ? ` • Ref: ${pr.transaction_ref}` : ''}
                      </div>
                      {pr.admin_note && <div className="text-[11px] text-slate-600 italic mt-0.5">{pr.admin_note}</div>}
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase ${
                      pr.status === 'paid'
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                        : pr.status === 'rejected'
                        ? 'bg-rose-100 text-rose-800 border border-rose-300'
                        : 'bg-amber-100 text-amber-800 border border-amber-300'
                    }`}>
                      {pr.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Immutable Transaction History */}
          <div className="bg-white rounded-2xl border border-[#E8D7B7] shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E8D7B7] bg-[#FFF9F0] flex items-center justify-between">
              <span className="font-bold text-xs text-[#17243B] uppercase tracking-wider">Immutable Credit &amp; Payout Ledger</span>
              <span className="text-[11px] font-mono text-[#6B7280]">{walletSummary.transactions?.length || 0}</span>
            </div>
            <div className="divide-y divide-[#E8D7B7]/60 max-h-72 overflow-y-auto">
              {(walletSummary.transactions || []).length === 0 ? (
                <p className="p-5 text-xs text-slate-500 text-center">No wallet transactions recorded yet.</p>
              ) : (
                walletSummary.transactions.map((tx: any) => (
                  <div key={tx.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#17243B] truncate">{tx.note || (tx.tx_type === 'credit' ? 'Order Credit' : 'Admin Payout')}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {tx.created_at ? new Date(tx.created_at).toLocaleString() : ''}
                        {tx.transaction_ref ? ` • Ref: ${tx.transaction_ref}` : ''}
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono">
                      <div className={`font-bold ${tx.tx_type === 'credit' ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {tx.tx_type === 'credit' ? '+' : '-'}${Number(tx.amount).toFixed(2)}
                      </div>
                      <div className="text-[10px] text-slate-500">Bal: ${Number(tx.balance_after).toFixed(2)}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Live Settlement History Breakdown Table */}
      <div className="bg-white border border-[#E8D7B7] rounded-2xl overflow-hidden shadow-sm">
        <div className="p-4 bg-[#FFF9F0] text-[#17345C] font-serif font-bold text-sm border-b border-[#E8D7B7] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-[#B88732]" />
            <span>Settlement History Breakdown</span>
          </div>
          <span className="text-xs font-mono font-normal text-[#687386]">
            {earnings.length} Record{earnings.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-[#E8D7B7] text-[#6B7280] font-mono uppercase text-[10px] tracking-wider">
                <th className="p-4">Reference</th>
                <th className="p-4">Order / Piece</th>
                <th className="p-4">Completion Date</th>
                <th className="p-4">Payout</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Accounting Voucher</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8D7B7] text-[#17243B]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="p-12 text-center text-slate-500 font-mono">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <RefreshCw className="w-6 h-6 animate-spin text-[#17345C]" />
                      <span>Loading real-time financial settlements...</span>
                    </div>
                  </td>
                </tr>
              ) : earnings.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-12 text-center text-slate-500 font-mono">
                    <div className="max-w-md mx-auto space-y-2">
                      <Sparkles className="w-8 h-8 text-[#D4AF37] mx-auto opacity-70" />
                      <h4 className="font-bold text-sm text-[#17243B]">No Settlement Records Yet</h4>
                      <p className="text-xs text-[#6B7280]">
                        Orders completed by you will automatically generate real-time modeller payout and bank credit records here.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                earnings.map((e) => {
                  const isSettled = e.status === 'Settled';
                  const isPartial = e.status === 'Partially Settled';

                  return (
                    <tr key={e.id} className="hover:bg-slate-50 transition-colors">
                      {/* Reference Column */}
                      <td className="p-4 font-mono font-bold text-[#09112B]">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[#17345C] bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                            {e.id}
                          </span>
                        </div>
                        {e.settlementRef && (
                          <span className="text-[10px] text-slate-500 font-mono block mt-1 truncate max-w-[120px]" title={e.settlementRef}>
                            Txn: {e.settlementRef}
                          </span>
                        )}
                      </td>

                      {/* Order / Piece Column */}
                      <td className="p-4 max-w-xs">
                        <div className="font-semibold text-[#17243B] truncate" title={e.title}>
                          {e.title}
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] text-[#6B7280] font-mono mt-0.5">
                          <span>{e.orderNumber}</span>
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                            e.entrySource === 'storefront_sale'
                              ? 'bg-blue-50 text-blue-700 border border-blue-200'
                              : 'bg-[#FFF9F0] text-[#B88732] border border-[#E8D7B7]'
                          }`}>
                            {e.entrySource === 'storefront_sale' ? 'Storefront Sale' : 'Custom CAD'}
                          </span>
                        </div>
                      </td>

                      {/* Completion Date */}
                      <td className="p-4 font-mono text-[#6B7280] whitespace-nowrap">
                        {e.completedDate}
                      </td>

                      {/* Payout Amounts */}
                      <td className="p-4 font-mono whitespace-nowrap">
                        <div className="font-bold text-emerald-700 text-sm">
                          ${e.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                        {e.amountPaid !== undefined && e.amountPaid > 0 && !isSettled && (
                          <div className="text-[10px] text-blue-600 font-semibold">
                            ${e.amountPaid.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} paid
                          </div>
                        )}
                        {e.balanceDue !== undefined && e.balanceDue > 0 && (
                          <div className="text-[10px] text-amber-600 font-medium">
                            ${e.balanceDue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} remaining
                          </div>
                        )}
                      </td>

                      {/* Status Badge */}
                      <td className="p-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold font-mono ${
                            isSettled
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : isPartial
                              ? 'bg-blue-50 text-blue-700 border border-blue-200'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}
                        >
                          {isSettled ? (
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Clock className="w-3 h-3 text-amber-600" />
                          )}
                          <span>{e.status}</span>
                        </span>
                        {e.settledAt && (
                          <span className="text-[10px] text-slate-400 block font-mono mt-0.5">
                            {e.settledAt}
                          </span>
                        )}
                      </td>

                      {/* Action: View Slip */}
                      <td className="p-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedVoucher(e)}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 font-bold text-xs font-mono transition-all inline-flex items-center gap-1 cursor-pointer shadow-2xs"
                        >
                          <Receipt className="w-3.5 h-3.5 text-slate-600" />
                          <span>View Voucher</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* POPUP MODAL: OFFICIAL CRAFTSMAN SETTLEMENT VOUCHER */}
      {selectedVoucher && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="relative w-full max-w-xl bg-white rounded-3xl border border-[#E8D7B7] shadow-2xl p-6 sm:p-8 space-y-6 text-[#17243B] animate-scale-in">
            <div className="flex items-center justify-between pb-3 border-b border-[#E8D7B7]">
              <div className="flex items-center gap-2">
                <Receipt className="w-5 h-5 text-[#D4AF37]" />
                <h3 className="font-serif text-lg font-bold text-[#17243B]">
                  CAD Modeller Settlement Voucher
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-slate-600" />
                  <span>Print Voucher</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedVoucher(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Voucher Printable Container */}
            <div className="p-6 rounded-2xl bg-gradient-to-b from-[#FBFBFE] to-white border border-slate-200 space-y-4 text-xs font-mono">
              <div className="flex items-start justify-between border-b border-slate-200 pb-3">
                <div>
                  <div className="font-serif text-base font-bold text-[#17345C] tracking-wide">
                    SHIULI CAD ATELIER
                  </div>
                  <div className="text-[10px] text-slate-500">Fine Jewellery CAD &amp; 3D Engineering Studio</div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-bold text-[#17345C]">{selectedVoucher.id}</div>
                  <div className="text-[10px] text-slate-500">{selectedVoucher.completedDate}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 py-1">
                <div>
                  <span className="text-[10px] text-slate-400 uppercase tracking-wider block">Artisan / Modeller</span>
                  <span className="font-bold text-slate-800 text-sm block">{staff.name}</span>
                  <span className="text-[11px] text-slate-500">{staff.role}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 uppercase tracking-wider block">Job Assignment</span>
                  <span className="font-bold text-slate-800 text-sm block">{selectedVoucher.orderNumber}</span>
                  <span className="text-[11px] text-slate-600 truncate block">{selectedVoucher.title}</span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-600">Total Agreed CAD Payout:</span>
                  <span className="font-bold text-slate-800">
                    ${selectedVoucher.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-600">Disbursed / Settled Amount:</span>
                  <span className="font-bold text-emerald-700">
                    ${(selectedVoucher.amountPaid ?? (selectedVoucher.status === 'Settled' ? selectedVoucher.amount : 0)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex justify-between items-center text-xs border-t border-slate-200 pt-2 font-bold">
                  <span className="text-slate-700">Remaining Balance Due:</span>
                  <span className="text-amber-700">
                    ${(selectedVoucher.balanceDue ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1 text-[11px]">
                <div>
                  <span className="text-slate-400 uppercase text-[9px] block">Payment Channel</span>
                  <span className="font-bold text-slate-700 uppercase flex items-center gap-1 mt-0.5">
                    {selectedVoucher.paymentMethod === 'cash' ? (
                      <><Banknote className="w-3.5 h-3.5 text-emerald-600" /> Cash in Hand</>
                    ) : selectedVoucher.paymentMethod === 'upi' ? (
                      <><Smartphone className="w-3.5 h-3.5 text-blue-600" /> UPI / QR Transfer</>
                    ) : (
                      <><Building2 className="w-3.5 h-3.5 text-indigo-600" /> Direct Bank NEFT</>
                    )}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 uppercase text-[9px] block">UTR / Transaction Ref</span>
                  <span className="font-bold text-slate-800 mt-0.5 block truncate">
                    {selectedVoucher.settlementRef || '—'}
                  </span>
                </div>
              </div>

              {selectedVoucher.notes && (
                <div className="pt-2 border-t border-slate-200 text-[11px]">
                  <span className="text-slate-400 uppercase text-[9px] block mb-0.5">Accounting Notes</span>
                  <span className="text-slate-700 italic">{selectedVoucher.notes}</span>
                </div>
              )}

              <div className="pt-6 flex justify-between items-center text-[10px] text-slate-400 border-t border-slate-200">
                <div>Authorized By: Shiuli CAD Studio Accounts</div>
                <div>Settlement Status: <strong className="text-emerald-700 uppercase">{selectedVoucher.status}</strong></div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
