import React, { useEffect, useState } from 'react';
import { X, AlertCircle, CheckCircle2, Image as ImageIcon } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-6 border-b border-[var(--border-hairline)]">
      <div>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--ink-primary)] editorial-headline">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1 text-sm text-[var(--ink-muted)] max-w-2xl">{subtitle}</p>
        )}
      </div>
      {action && <div className="flex items-center gap-2 shrink-0 flex-wrap">{action}</div>}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  size = 'md',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const widthMap = {
    sm: 'max-w-md',
    md: 'max-w-xl',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`w-full ${widthMap[size]} surface-card shadow-xl max-h-[90vh] flex flex-col animate-enter overflow-hidden`}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[var(--border-hairline)]">
          <div className="min-w-0">
            <h2 className="font-display text-2xl font-semibold text-[var(--ink-primary)] leading-tight">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-[var(--ink-muted)] mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors shrink-0"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-6 py-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Delete',
  destructive = true,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} onClose={onCancel} title={title} size="sm">
      <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">{message}</p>
      <div className="mt-6 flex items-center justify-end gap-2">
        <button type="button" onClick={onCancel} className="btn-secondary px-4 py-2 text-sm font-medium rounded-lg">
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
            destructive
              ? 'bg-[#B4535E] text-white hover:bg-[#9D434E]'
              : 'btn-primary'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-14 px-6 surface-card">
      <div className="w-12 h-12 rounded-2xl bg-[var(--bg-lavender)] text-[var(--accent-lavender)] flex items-center justify-center mb-4">
        {icon}
      </div>
      <h3 className="font-display text-2xl font-semibold text-[var(--ink-primary)]">{title}</h3>
      <p className="mt-1.5 text-sm text-[var(--ink-muted)] max-w-md leading-relaxed">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="btn-primary mt-5 px-5 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function SkeletonRows({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="h-14 rounded-xl bg-[var(--bg-subtle)] animate-pulse"
        />
      ))}
    </div>
  );
}

export function ToastBanner({
  toast,
  onDismiss,
}: {
  toast: { type: 'success' | 'error'; message: string } | null;
  onDismiss: () => void;
}) {
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(onDismiss, 4000);
    return () => clearTimeout(t);
  }, [toast, onDismiss]);

  if (!toast) return null;

  return (
    <div className="fixed bottom-5 right-5 z-[60] max-w-sm animate-enter no-print">
      <div
        className={`flex items-center gap-3 px-4 py-3 rounded-xl shadow-lg border text-sm font-medium ${
          toast.type === 'success'
            ? 'bg-[var(--bg-surface)] border-[#B7D1C3] text-[#2F5B47] dark:border-[#3D5D4E] dark:text-[#A9D1BE]'
            : 'bg-[var(--bg-surface)] border-[#E4B8BE] text-[#8F3542] dark:border-[#6A3640] dark:text-[#F0B3BC]'
        }`}
      >
        {toast.type === 'success' ? (
          <CheckCircle2 className="w-4 h-4 shrink-0" />
        ) : (
          <AlertCircle className="w-4 h-4 shrink-0" />
        )}
        <span className="leading-snug">{toast.message}</span>
        <button
          type="button"
          onClick={onDismiss}
          className="ml-auto opacity-60 hover:opacity-100"
          aria-label="Dismiss notification"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

export function ProtectedImage({
  imageId,
  externalUrl,
  alt,
  className = 'w-full h-full object-cover',
}: {
  imageId?: number;
  externalUrl?: string | null;
  alt: string;
  className?: string;
}) {
  const [src, setSrc] = useState<string | null>(externalUrl || null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setFailed(false);

    if (externalUrl) {
      setSrc(externalUrl);
      return;
    }

    if (!imageId) {
      setFailed(true);
      return;
    }

    authFetch(`/api/gallery/${imageId}/image`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Image unavailable');
        const blob = await res.blob();
        objectUrl = URL.createObjectURL(blob);
        if (active) setSrc(objectUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [imageId, externalUrl]);

  if (failed || !src) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-[var(--bg-lavender)] via-[var(--bg-subtle)] to-[var(--bg-blush)] flex flex-col items-center justify-center p-4 text-[var(--ink-muted)]">
        <ImageIcon className="w-6 h-6 opacity-60 mb-1.5" />
        <span className="text-xs text-center truncate max-w-full">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
