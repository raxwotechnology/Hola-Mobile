'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getAuthProfile, hasSession } from '../lib/api';
import { can } from '../lib/permissions';

/** Wraps a section (used from its layout.js): shows the page only if the logged-in role has `need`, e.g. "inventory.view". */
export default function PermissionGate({ need, label, children }) {
  const router = useRouter();
  const [state, setState] = useState('checking'); // checking | allowed | denied

  useEffect(() => {
    if (!hasSession()) {
      router.replace('/login');
      return;
    }
    getAuthProfile()
      .then(({ data }) => setState(can(data, need) ? 'allowed' : 'denied'))
      .catch(() => router.replace('/login'));
  }, [need, router]);

  if (state === 'allowed') return children;
  if (state == 'checking') return null;
  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--bg)', padding: 24 }}>
      <div style={{ maxWidth: 420, textAlign: 'center', background: '#fff', border: '1px solid var(--border)', borderRadius: 20, padding: 32, boxShadow: '0 12px 32px rgba(28,41,84,0.08)' }}>
        <h1 style={{ margin: 0, fontSize: '1.25rem', color: '#1c2954' }}>No access to {label}</h1>
        <p style={{ margin: '8px 0 20px', color: 'var(--secondary)' }}>Your role does not include this section. Ask the shop owner to update your role if you need it.</p>
        <Link href="/" style={{ display: 'inline-block', background: 'var(--primary)', color: '#fff', borderRadius: 12, padding: '10px 20px', fontWeight: 700, textDecoration: 'none' }}>Back to dashboard</Link>
      </div>
    </main>
  );
}
