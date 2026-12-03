import { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { Button, Modal } from './index.js';
import safetyService from '../services/safety.service.js';

const REPORT_REASONS = [
  { value: 'SPAM', label: 'Spam or self-promotion' },
  { value: 'HARASSMENT', label: 'Harassment or abusive behavior' },
  { value: 'FAKE_PROFILE', label: 'Fake or misleading profile' },
  { value: 'OTHER', label: 'Other safety concern' },
];

export function ReportBlockModal({
  isOpen,
  onClose,
  targetUser,
  matchId,
  onSuccess,
  onBlocked,
}) {
  const [reason, setReason] = useState('SPAM');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const targetUserId = targetUser?._id || targetUser?.id;

  const handleReport = async (e) => {
    e.preventDefault();
    if (!targetUserId) return;
    setBusy(true);
    setError('');
    try {
      await safetyService.submitReport({
        targetUserId,
        targetType: 'USER',
        reason,
        details: details.trim(),
        matchId,
      });
      onSuccess?.('Report submitted. Thank you for keeping TeamUp safe.');
      onClose?.();
    } catch (err) {
      setError(err?.message || 'Unable to submit report.');
    } finally {
      setBusy(false);
    }
  };

  const handleBlock = async () => {
    if (!targetUserId) return;
    setBusy(true);
    setError('');
    try {
      await safetyService.blockUser({ targetUserId, reason });
      onSuccess?.(`${targetUser?.name || 'User'} has been blocked.`);
      onBlocked?.(targetUserId);
      onClose?.();
    } catch (err) {
      setError(err?.message || 'Unable to block user.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Safety · ${targetUser?.name || 'Builder'}`}
      maxWidth="max-w-md"
    >
      {error && (
        <div
          role="alert"
          className="mb-3 rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-700"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleReport} className="space-y-4">
        <div>
          <label
            htmlFor="report-reason"
            className="mb-1.5 block text-xs font-semibold text-slate-700"
          >
            Reason
          </label>
          <select
            id="report-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#4F46E5] focus:outline-none"
          >
            {REPORT_REASONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="report-details"
            className="mb-1.5 block text-xs font-semibold text-slate-700"
          >
            Details (optional)
          </label>
          <textarea
            id="report-details"
            rows={3}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder="Share context to help moderators review..."
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#4F46E5] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <Button
            type="button"
            variant="danger"
            size="sm"
            isLoading={busy}
            onClick={handleBlock}
          >
            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            Block User
          </Button>

          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm" isLoading={busy}>
              Submit Report
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

export default ReportBlockModal;
