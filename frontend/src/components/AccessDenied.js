'use client';

import Link from 'next/link';
import { Card, Button } from './ui';

export default function AccessDenied({
  title = 'Access Denied',
  message = 'You do not have permission to access or perform actions in this section.',
  actionLabel = 'Return to Dashboard',
  actionHref = '/',
}) {
  return (
    <Card style={{ margin: '40px auto', maxWidth: 540, textAlign: 'center', padding: '40px 24px' }}>
      <div
        style={{
          width: 56,
          height: 56,
          borderRadius: '50%',
          backgroundColor: '#fee2e2',
          color: '#dc2626',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 28,
          margin: '0 auto 16px',
        }}
        aria-hidden="true"
      >
        🔒
      </div>
      <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8, color: 'var(--heading, #111827)' }}>
        {title}
      </h2>
      <p style={{ color: 'var(--secondary, #4b5563)', fontSize: 14, lineHeight: 1.5, marginBottom: 24 }}>
        {message}
      </p>
      <div>
        <Link href={actionHref} style={{ textDecoration: 'none' }}>
          <Button variant="secondary">{actionLabel}</Button>
        </Link>
      </div>
    </Card>
  );
}
