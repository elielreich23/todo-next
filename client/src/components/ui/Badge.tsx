'use client';

import React from 'react';
import styles from './ui.module.css';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: 'neutral' | 'success' | 'warning' | 'danger';
}

export function Badge({ tone = 'neutral', className = '', children, ...rest }: BadgeProps) {
  const toneClass =
    tone === 'success'
      ? styles.badgeSuccess
      : tone === 'warning'
      ? styles.badgeWarning
      : tone === 'danger'
      ? styles.badgeDanger
      : styles.badgeNeutral;

  return (
    <span className={`${styles.badge} ${toneClass} ${className}`.trim()} {...rest}>
      {children}
    </span>
  );
}
