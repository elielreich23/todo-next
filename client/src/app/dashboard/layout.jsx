"use client";

import { Suspense, useEffect, useState, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useUser } from '../../contexts/UserContext';
import DashboardShell from './dashboard';
import { DashboardSkeleton } from '../../components/SkeletonLoader';
import PageTransition from '../../components/PageTransition/PageTransition';
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts';
import { getAccessToken } from '../../utils/storage';

const NotificationBell = dynamic(
  () => import('../../components/NotificationBell/NotificationBell').then((mod) => ({ default: mod.default })),
  { ssr: false, loading: () => <div className="dashboard-toolbar-placeholder" aria-hidden="true" /> }
);

const CommandPalette = dynamic(
  () => import('../../components/CommandPalette/CommandPalette'),
  { ssr: false, loading: () => null }
);

const ShortcutHelpModal = dynamic(
  () => import('../../components/ShortcutHelpModal/ShortcutHelpModal'),
  { ssr: false, loading: () => null }
);

export default function DashboardLayout({ children }) {
  // Auth gate and global dashboard overlays live here so every nested dashboard route shares them.
  const router = useRouter();
  const { isAuthenticated, isLoading } = useUser();
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [shortcutHelpOpen, setShortcutHelpOpen] = useState(false);

  const closeOverlays = useCallback(() => {
    setCommandPaletteOpen(false);
    setShortcutHelpOpen(false);
  }, []);

  useKeyboardShortcuts({
    onOpenCommandPalette: () => setCommandPaletteOpen(true),
    onOpenHelp: () => setShortcutHelpOpen(true),
    onClose: closeOverlays,
  });

  // Redirect anonymous users away from protected dashboard routes once auth state is known.
  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace('/auth/signin');
    }
  }, [isAuthenticated, isLoading, router]);

  // Preserve a skeleton during token rehydration to avoid flashing protected content or blank UI.
  const mayHaveSession = isAuthenticated || (typeof window !== 'undefined' && !!getAccessToken());

  if (isLoading && !mayHaveSession) {
    return (
      <div className="dashboard-auth-loading">
        <DashboardSkeleton />
      </div>
    );
  }

  if (!isLoading && !isAuthenticated) {
    return null;
  }

  return (
    <>
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>
      <DashboardShell>
        <div className="dashboard-layout-inner">
          {/* Shared dashboard toolbar for cross-route actions such as notifications. */}
          <div className="dashboard-layout-toolbar">
            <Suspense fallback={<div className="dashboard-toolbar-placeholder" aria-hidden="true" />}>
              <NotificationBell />
            </Suspense>
          </div>
          {/* Route content swaps inside the shell while keeping sidebar, shortcuts, and transitions stable. */}
          <main id="main-content" tabIndex={-1}>
            {isLoading ? (
              <DashboardSkeleton />
            ) : (
              <PageTransition>{children}</PageTransition>
            )}
          </main>
        </div>
      </DashboardShell>
      {/* Mount overlays on demand so their chunks are only fetched when opened. */}
      {commandPaletteOpen && (
        <CommandPalette isOpen={commandPaletteOpen} onClose={() => setCommandPaletteOpen(false)} />
      )}
      {shortcutHelpOpen && (
        <ShortcutHelpModal isOpen={shortcutHelpOpen} onClose={() => setShortcutHelpOpen(false)} />
      )}
    </>
  );
}
