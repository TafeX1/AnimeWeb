'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useApp } from '@/components/AppProviders';
import SignInGate from '@/components/SignInGate';

export default function AdminLogsPage() {
  const { user, session, profile, authLoading, lang, t } = useApp();
  const [activeTab, setActiveTab] = useState('reports');
  const [reports, setReports] = useState([]);
  const [logs, setLogs] = useState([]);
  const [members, setMembers] = useState([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const isMountedRef = useRef(true);
  const isStaff = profile && ['mod', 'admin', 'owner'].includes(profile.role);
  const isOwner = profile?.role === 'owner';

  const loadData = useCallback(async () => {
    if (!user?.id || !isStaff) return;
    setLoading(true);
    setError('');

    const [reportsRes, logsRes] = await Promise.all([
      supabase
        .from('reports')
        .select(
          'id, reporter_id, target_type, target_id, reported_user_id, reason, status, resolved_by, created_at, reporter:reporter_id(username), reported:reported_user_id(username, strikes_count, is_banned)'
        )
        .order('created_at', { ascending: false })
        .limit(80),
      supabase
        .from('moderation_logs')
        .select(
          'id, event_type, actor_id, target_user_id, snippet, reason, created_at, actor:actor_id(username), target:target_user_id(username)'
        )
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    if (!isMountedRef.current) return;

    if (reportsRes.error) setError(reportsRes.error.message);
    else setReports(reportsRes.data ?? []);

    if (logsRes.error) setError(logsRes.error.message);
    else setLogs(logsRes.data ?? []);

    if (isOwner) {
      const { data: profs } = await supabase
        .from('profiles')
        .select('id, username, display_name, role, strikes_count, is_banned')
        .order('created_at', { ascending: false })
        .limit(50);
      if (isMountedRef.current && profs) {
        setMembers(profs);
      }
    }

    setLoading(false);
  }, [isOwner, isStaff, user?.id]);

  useEffect(() => {
    isMountedRef.current = true;
    loadData();
    return () => {
      isMountedRef.current = false;
    };
  }, [loadData]);

  if (authLoading) {
    return <div className="surface-card muted-text">...</div>;
  }

  if (!user) {
    return (
      <section className="surface-card">
        <SignInGate messageKey="signInRequiredProfile" />
      </section>
    );
  }

  if (!isStaff) {
    return (
      <section className="surface-card">
        <div className="alert-box alert-danger">
          {lang === 'ar'
            ? 'هذه الصفحة مخصصة للمشرفين (Mods / Admins / Owner) فقط.'
            : 'Access restricted to Moderators, Admins, and Owner.'}
        </div>
      </section>
    );
  }

  const handleResolveAndRemove = async (report) => {
    setError('');
    setFeedback('');

    if (report.target_type === 'comment') {
      await supabase
        .from('comments')
        .update({ moderation_status: 'removed' })
        .eq('id', report.target_id);

      await supabase.from('moderation_logs').insert({
        event_type: 'comment_removed',
        actor_id: user.id,
        target_user_id: report.reported_user_id,
        reason: `Resolved report: ${report.reason}`,
      });
    } else if (report.target_type === 'live_message') {
      await supabase
        .from('live_chat_messages')
        .update({ is_deleted: true })
        .eq('id', report.target_id);

      await supabase.from('moderation_logs').insert({
        event_type: 'live_msg_removed',
        actor_id: user.id,
        target_user_id: report.reported_user_id,
        reason: `Resolved report: ${report.reason}`,
      });
    }

    await supabase
      .from('reports')
      .update({ status: 'resolved', resolved_by: user.id })
      .eq('id', report.id);

    setFeedback(lang === 'ar' ? 'تم حل البلاغ وحذف المحتوى.' : 'Report resolved and content removed.');
    await loadData();
  };

  const handleDismissReport = async (reportId) => {
    setError('');
    setFeedback('');

    await supabase
      .from('reports')
      .update({ status: 'dismissed', resolved_by: user.id })
      .eq('id', reportId);

    setFeedback(lang === 'ar' ? 'تم رفض البلاغ.' : 'Report dismissed.');
    await loadData();
  };

  const handleIssueStrike = async (report) => {
    setError('');
    setFeedback('');

    const res = await fetch('/api/admin/action', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session?.access_token ?? ''}`,
      },
      body: JSON.stringify({
        action: 'issue_strike',
        targetUserId: report.reported_user_id,
        reason: report.reason,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      setError(data?.error || 'Failed to issue strike');
      return;
    }

    setFeedback(
      lang === 'ar'
        ? `تم تسجيل مخالفة. إجمالي المخالفات: ${data.strikes_count}`
        : `Strike issued. Total strikes: ${data.strikes_count}${data.is_banned ? ' (Auto-banned)' : ''}`
    );
    await loadData();
  };

  const handleRoleUpdate = async (targetUserId, nextRole) => {
    if (!isOwner) return;
    setError('');
    setFeedback('');

    const res = await fetch('/api/admin/action', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session?.access_token ?? ''}`,
      },
      body: JSON.stringify({
        action: 'assign_role',
        targetUserId,
        nextRole,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      setError(data?.error || 'Failed to update role');
      return;
    }

    setFeedback(lang === 'ar' ? 'تم تحديث الصلاحية بنجاح.' : `Role updated to ${nextRole}.`);
    await loadData();
  };

  const filteredMembers = members.filter((m) =>
    m.username.toLowerCase().includes(memberSearch.trim().toLowerCase())
  );

  return (
    <div className="stack-lg">
      <section className="surface-card stack-md">
        <div className="row-between">
          <h1 style={{ margin: 0, fontSize: 'var(--text-xl)' }}>{t('adminTitle')}</h1>
          <span className="badge badge-accent">{profile.role}</span>
        </div>

        <div className="tabs-bar">
          <button
            type="button"
            className={`tab-btn ${activeTab === 'reports' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('reports')}
          >
            {t('openReportsTab')} ({reports.length})
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === 'logs' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('logs')}
          >
            {t('logsTab')} ({logs.length})
          </button>
          {isOwner && (
            <button
              type="button"
              className={`tab-btn ${activeTab === 'roles' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('roles')}
            >
              {t('rolesTab')}
            </button>
          )}
        </div>

        {error && <div className="alert-box alert-danger">{error}</div>}
        {feedback && <div className="alert-box alert-success">{feedback}</div>}
        {loading && <p className="muted-text">...</p>}

        {activeTab === 'reports' && (
          <div className="stack-md">
            {reports.length === 0 ? (
              <p className="muted-text">No reports found.</p>
            ) : (
              reports.map((r) => (
                <article key={r.id} className="surface-elevated stack-sm">
                  <div className="row-between">
                    <div className="row-wrap">
                      <span className="badge">{r.target_type}</span>
                      <span
                        className={`badge ${
                          r.status === 'open'
                            ? 'badge-warning'
                            : r.status === 'resolved'
                              ? 'badge-airing'
                              : 'badge-finished'
                        }`}
                      >
                        {r.status}
                      </span>
                      <span className="muted-text">
                        @{r.reported?.username || 'user'} (Strikes: {r.reported?.strikes_count ?? 0})
                      </span>
                    </div>
                    <span className="muted-text" style={{ fontSize: 'var(--text-xs)' }}>
                      {new Date(r.created_at).toLocaleString()}
                    </span>
                  </div>

                  <p style={{ margin: 0, fontSize: 'var(--text-sm)' }}>
                    <strong>{lang === 'ar' ? 'السبب:' : 'Reason:'}</strong> {r.reason}
                  </p>

                  {r.status === 'open' && (
                    <div className="row-wrap">
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => handleResolveAndRemove(r)}
                      >
                        {t('resolveReport')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleIssueStrike(r)}
                      >
                        {t('issueStrike')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => handleDismissReport(r.id)}
                      >
                        {t('dismissReport')}
                      </button>
                    </div>
                  )}
                </article>
              ))
            )}
          </div>
        )}

        {activeTab === 'logs' && (
          <div className="stack-sm">
            {logs.length === 0 ? (
              <p className="muted-text">No moderation logs yet.</p>
            ) : (
              logs.map((log) => (
                <article key={log.id} className="surface-elevated stack-sm">
                  <div className="row-between">
                    <div className="row-wrap">
                      <span
                        className={`badge ${
                          log.event_type === 'ai_block' || log.event_type === 'user_strike'
                            ? 'badge-danger'
                            : log.event_type === 'appeal'
                              ? 'badge-warning'
                              : 'badge-accent'
                        }`}
                      >
                        {log.event_type}
                      </span>
                      {log.actor?.username && (
                        <span className="muted-text">Actor: @{log.actor.username}</span>
                      )}
                      {log.target?.username && (
                        <span className="muted-text">Target: @{log.target.username}</span>
                      )}
                    </div>
                    <span className="muted-text" style={{ fontSize: 'var(--text-xs)' }}>
                      {new Date(log.created_at).toLocaleString()}
                    </span>
                  </div>
                  {log.reason && (
                    <div style={{ fontSize: 'var(--text-sm)' }}>{log.reason}</div>
                  )}
                  {log.snippet && (
                    <code
                      style={{
                        fontSize: 'var(--text-xs)',
                        color: 'var(--text-secondary)',
                        whiteSpace: 'pre-wrap',
                      }}
                    >
                      {log.snippet}
                    </code>
                  )}
                </article>
              ))
            )}
          </div>
        )}

        {activeTab === 'roles' && isOwner && (
          <div className="stack-md">
            <input
              type="search"
              className="field-input"
              placeholder={lang === 'ar' ? 'ابحث باسم المستخدم...' : 'Filter by username...'}
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
            />

            <div className="stack-sm">
              {filteredMembers.map((m) => (
                <div key={m.id} className="surface-elevated row-between">
                  <div className="row-wrap">
                    <strong>@{m.username}</strong>
                    <span className="badge badge-accent">{m.role}</span>
                    {m.is_banned && <span className="badge badge-danger">Banned</span>}
                  </div>

                  {m.role !== 'owner' && (
                    <div className="row-wrap">
                      <select
                        className="field-select"
                        style={{ width: 'auto' }}
                        value={m.role}
                        onChange={(e) => handleRoleUpdate(m.id, e.target.value)}
                      >
                        <option value="user">user</option>
                        <option value="mod">mod</option>
                        <option value="admin">admin</option>
                      </select>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
