'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { buildModerationLogPayload } from '@/lib/moderation';
import { useApp } from './AppProviders';

export default function ReportModal({ target, onClose, onReported }) {
  const { user, t } = useApp();
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!target) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!user?.id || !reason.trim()) return;

    setSubmitting(true);
    setError('');

    const { error: reportErr } = await supabase.from('reports').insert({
      reporter_id: user.id,
      target_type: target.targetType,
      target_id: target.targetId,
      reported_user_id: target.reportedUserId,
      reason: reason.trim(),
    });

    if (reportErr) {
      setError(reportErr.message);
      setSubmitting(false);
      return;
    }

    await supabase.from('moderation_logs').insert(
      buildModerationLogPayload({
        eventType: 'report_created',
        actorId: user.id,
        targetUserId: target.reportedUserId,
        snippet: target.snippet,
        reason: reason.trim(),
      })
    );

    setSubmitting(false);
    onReported?.();
    onClose();
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={t('reportTitle')}>
      <div className="modal-card stack-md">
        <div className="row-between">
          <h3 style={{ margin: 0 }}>{t('reportTitle')}</h3>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="stack-md">
          <div className="field-group">
            <label className="field-label" htmlFor="report-reason-input">
              {t('reportReasonPlaceholder')}
            </label>
            <textarea
              id="report-reason-input"
              className="field-textarea"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
            />
          </div>

          {error && <div className="alert-box alert-danger">{error}</div>}

          <div className="row-wrap">
            <button type="submit" className="btn btn-danger btn-sm" disabled={submitting}>
              {submitting ? t('saving') : t('submitReport')}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
              {t('cancel')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
