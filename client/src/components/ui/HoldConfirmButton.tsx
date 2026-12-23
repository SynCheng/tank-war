import React, { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';

interface HoldConfirmButtonProps {
  label: React.ReactNode;
  holdingLabel?: React.ReactNode;
  hint?: string;
  durationMs?: number;
  disabled?: boolean;
  className?: string;
  title?: string;
  onConfirm: () => void;
}

/**
 * Destructive hold-to-confirm button (Emil clip-path asymmetric timing + Apple forgiveness):
 * - Deliberate 1.15s linear clip-path fill while held
 * - Instant 200ms ease-out snapback on early release
 * - Pointer capture prevents accidental drift; brief tap surfaces a gentle hint
 */
export const HoldConfirmButton: React.FC<HoldConfirmButtonProps> = ({
  label,
  holdingLabel = '继续按住确认…',
  hint = '请长按 1 秒确认此操作',
  durationMs = 1150,
  disabled = false,
  className,
  title,
  onConfirm,
}) => {
  const [holding, setHolding] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const holdTimerRef = useRef<number | null>(null);
  const hintTimerRef = useRef<number | null>(null);
  const confirmedRef = useRef(false);
  const onConfirmRef = useRef(onConfirm);
  onConfirmRef.current = onConfirm;

  const clearHold = (showTapHint: boolean) => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setHolding(false);
    if (showTapHint && !confirmedRef.current) {
      setShowHint(true);
      if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current);
      hintTimerRef.current = window.setTimeout(() => setShowHint(false), 2200);
    }
  };

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
      if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current);
    };
  }, []);

  const beginHold = () => {
    if (disabled || holding) return;
    confirmedRef.current = false;
    setShowHint(false);
    setHolding(true);
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      confirmedRef.current = true;
      setHolding(false);
      onConfirmRef.current();
    }, durationMs);
  };

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
      <button
        type="button"
        disabled={disabled}
        title={title ?? hint}
        aria-label={typeof label === 'string' ? `${label}（${hint}）` : hint}
        className={clsx('hold-confirm-btn', className, { holding })}
        onPointerDown={(e) => {
          if (e.button !== 0 && e.pointerType === 'mouse') return;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          beginHold();
        }}
        onPointerUp={() => clearHold(true)}
        onPointerCancel={() => clearHold(false)}
        onLostPointerCapture={() => {
          if (holding) clearHold(false);
        }}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
            e.preventDefault();
            beginHold();
          }
        }}
        onKeyUp={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            clearHold(true);
          }
        }}
        onBlur={() => {
          if (holding) clearHold(false);
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>{label}</span>
        <span className="hold-confirm-fill" aria-hidden="true">
          {holdingLabel}
        </span>
      </button>
      {showHint && (
        <span className="hold-confirm-hint" role="status">
          {hint}
        </span>
      )}
    </span>
  );
};
