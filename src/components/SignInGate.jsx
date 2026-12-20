'use client';

import Link from 'next/link';
import { useApp } from './AppProviders';

export default function SignInGate({ messageKey }) {
  const { t } = useApp();

  return (
    <div className="sign-in-gate">
      <strong>{t('signInRequiredTitle')}</strong>
      <p className="muted-text" style={{ margin: 0 }}>
        {t(messageKey)}
      </p>
      <Link href="/auth" className="btn btn-primary btn-sm">
        {t('signInCta')}
      </Link>
    </div>
  );
}
