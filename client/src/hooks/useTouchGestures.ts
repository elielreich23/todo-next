'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject, TouchEvent as ReactTouchEvent } from 'react';

interface SwipeOptions {
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  threshold?: number;
}

/**
 * Lightweight horizontal swipe detector that yields to vertical scrolling.
 */
export function useSwipe({ onSwipeLeft, onSwipeRight, threshold = 56 }: SwipeOptions) {
  const startRef = useRef<{ x: number; y: number } | null>(null);

  const onTouchStart = useCallback((e: ReactTouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    startRef.current = { x: touch.clientX, y: touch.clientY };
  }, []);

  const onTouchEnd = useCallback(
    (e: ReactTouchEvent) => {
      const start = startRef.current;
      startRef.current = null;
      const touch = e.changedTouches[0];
      if (!start || !touch) return;

      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (Math.abs(dx) < threshold || Math.abs(dx) <= Math.abs(dy) * 1.3) return;

      if (dx > 0) onSwipeRight?.();
      else onSwipeLeft?.();
    },
    [onSwipeLeft, onSwipeRight, threshold]
  );

  return { onTouchStart, onTouchEnd };
}

interface PullToRefreshOptions {
  targetRef: RefObject<HTMLElement | null>;
  onRefresh: () => Promise<void> | void;
  threshold?: number;
  maxPull?: number;
  enabled?: boolean;
}

/**
 * Touch pull-to-refresh for mobile viewports when scrolled to the top.
 */
export function usePullToRefresh({
  targetRef,
  onRefresh,
  threshold = 64,
  maxPull = 96,
  enabled = true,
}: PullToRefreshOptions) {
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const pullRef = useRef(0);
  const refreshingRef = useRef(false);

  useEffect(() => {
    const el = targetRef.current;
    if (!enabled || !el) return;

    const isAtTop = () => el.scrollTop <= 0 && (typeof window === 'undefined' || window.scrollY <= 0);

    const handleTouchStart = (e: TouchEvent) => {
      if (refreshingRef.current || !isAtTop()) return;
      const touch = e.touches[0];
      if (!touch) return;
      startRef.current = { x: touch.clientX, y: touch.clientY };
    };

    const handleTouchMove = (e: TouchEvent) => {
      const start = startRef.current;
      if (!start || refreshingRef.current) return;
      const touch = e.touches[0];
      if (!touch) return;

      const dy = touch.clientY - start.y;
      const dx = touch.clientX - start.x;
      if (dy <= 0 || Math.abs(dx) > dy) {
        if (pullRef.current !== 0) {
          pullRef.current = 0;
          setPullDistance(0);
        }
        return;
      }

      const damped = Math.min(maxPull, Math.round(dy * 0.5));
      pullRef.current = damped;
      setPullDistance(damped);
    };

    const handleTouchEnd = async () => {
      const pulled = pullRef.current;
      startRef.current = null;
      pullRef.current = 0;

      if (pulled < threshold || refreshingRef.current) {
        setPullDistance(0);
        return;
      }

      refreshingRef.current = true;
      setIsRefreshing(true);
      setPullDistance(threshold * 0.6);
      try {
        await onRefresh();
      } finally {
        refreshingRef.current = false;
        setIsRefreshing(false);
        setPullDistance(0);
      }
    };

    el.addEventListener('touchstart', handleTouchStart, { passive: true });
    el.addEventListener('touchmove', handleTouchMove, { passive: true });
    el.addEventListener('touchend', handleTouchEnd, { passive: true });
    el.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    return () => {
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchmove', handleTouchMove);
      el.removeEventListener('touchend', handleTouchEnd);
      el.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [targetRef, onRefresh, threshold, maxPull, enabled]);

  return { pullDistance, isRefreshing, isReady: pullDistance >= threshold };
}
