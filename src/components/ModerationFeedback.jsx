'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { buildAppealLogPayload } from '@/lib/moderation';
import { useApp } from './AppProviders';

export default function ModerationFeedback({ blockResult, originalText, onClose }) {
  const { user, t } = useApp();
  const [showAppealForm, setShowAppealForm] = useState(false);
  const [appealReason, setAppealReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  if (!blockResult?.blocked) return null;

  const handleSubmitAppeal = async (e) => {
    e.preventDefault();
    if (!user?.id) return;

    setSubmitting(true);
    setError('');

    const payload = buildAppealLogPayload({
      actorId: user.id,
      originalSnippet: originalText,
      appealReason,
    });

    const { error: insertErr } = await supabase.from('moderation_logs').insert(payload);

    if (insertErr) {
      setError(insertErr.message);
      setSubmitting(false);
      return;
    }

    setSubmitted(true);
    setSubmitting(false);
  };

  return (
    <div className="alert-box alert-danger stack-sm" role="alert">
      <div className="row-between">
        <span>{blockResult.userMessage}</span>
        {onClose && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            ✕
          </button>
        )}
      </div>

      {submitted ? (
        <p className="alert-box alert-info" style={{ margin: 0 }}>
          {t('appealSent')}
        </p>
      ) : blockResult.moderationLogPayload && user?.id ? (
        showAppealForm ? (
          <form onSubmit={handleSubmitAppeal} className="stack-sm">
            <textarea
              className="field-textarea"
              value={appealReason}
              onChange={(e) => setAppealReason(e.target.value)}
              placeholder={t('appealPlaceholder')}
              required
            />
            {error && <span className="muted-text">{error}</span>}
            <div className="row-wrap">
              <button type="submit" className="btn btn-secondary btn-sm" disabled={submitting}>
                {submitting ? t('saving') : t('submitAppeal')}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowAppealForm(false)}
              >
                {t('cancel')}
              </button>
            </div>
          </form>
        ) : (
          <div className="row-wrap">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowAppealForm(true)}
            >
              {t('appealBtn')}
            </button>
          </div>
        )
      ) : null}
    </div>
  );
}
