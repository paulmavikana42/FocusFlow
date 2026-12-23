/**
 * @file src/components/HelpTooltip.tsx
 * @description Infobulle contextuelle (`?`) rendue via `createPortal` dans `document.body`.
 * Supporte le survol souris, l'épinglage au clic/touch, la fermeture via `Escape`/clic extérieur
 * et s'adapte proprement aux modes sombre et clair.
 */
import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

interface HelpTooltipProps {
  label: string;
  children: React.ReactNode;
  align?: 'left' | 'right' | 'center';
}

interface TooltipPosition {
  top: number;
  left: number;
  width: number;
  placement: 'top' | 'bottom';
  originX: number;
}

export const HelpTooltip: React.FC<HelpTooltipProps> = ({
  label,
  children,
  align = 'center',
}) => {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [coords, setCoords] = useState<TooltipPosition | null>(null);

  const buttonRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const tooltipId = useId();

  const updatePosition = useCallback(() => {
    const btn = buttonRef.current;
    if (!btn) return;

    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const gap = 8;
    const width = Math.min(272, vw - margin * 2);

    let idealLeft = rect.left + rect.width / 2 - width / 2;
    if (align === 'left') {
      idealLeft = rect.left;
    } else if (align === 'right') {
      idealLeft = rect.right - width;
    }

    const left = Math.max(margin, Math.min(idealLeft, vw - width - margin));
    const measuredHeight = tooltipRef.current?.offsetHeight ?? 116;

    const spaceAbove = rect.top - margin - gap;
    const spaceBelow = vh - rect.bottom - margin - gap;

    let placement: 'top' | 'bottom' = 'top';
    let top = rect.top - measuredHeight - gap;

    if (spaceAbove < measuredHeight && spaceBelow > spaceAbove) {
      placement = 'bottom';
      top = rect.bottom + gap;
    }

    top = Math.max(margin, Math.min(top, vh - measuredHeight - margin));

    const triggerCenterX = rect.left + rect.width / 2;
    const originX = Math.max(16, Math.min(width - 16, triggerCenterX - left));

    setCoords((prev) => {
      if (
        prev &&
        Math.abs(prev.top - top) < 0.5 &&
        Math.abs(prev.left - left) < 0.5 &&
        Math.abs(prev.width - width) < 0.5 &&
        prev.placement === placement &&
        Math.abs(prev.originX - originX) < 0.5
      ) {
        return prev;
      }
      return { top, left, width, placement, originX };
    });
  }, [align]);

  useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const rafId = window.requestAnimationFrame(() => updatePosition());
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && tooltipRef.current) {
      resizeObserver = new ResizeObserver(() => updatePosition());
      resizeObserver.observe(tooltipRef.current);
    }

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        buttonRef.current?.contains(target) ||
        tooltipRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
      setPinned(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setPinned(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, updatePosition]);

  return (
    <div
      className="relative inline-flex items-center"
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') {
          setOpen(true);
        }
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse' && !pinned) {
          setOpen(false);
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => {
            const next = !prev;
            setPinned(next);
            return next;
          });
        }}
        className="ff-press relative flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold leading-none hover:border-[var(--ff-border-strong)] hover:text-[var(--ff-text)] before:absolute before:-inset-2 before:content-['']"
        style={{
          backgroundColor: open ? 'var(--ff-elevated)' : 'transparent',
          borderColor: open ? 'var(--ff-border-strong)' : 'var(--ff-border)',
          color: open ? 'var(--ff-text)' : 'var(--ff-text-muted)',
        }}
      >
        ?
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={tooltipRef}
            id={tooltipId}
            role="tooltip"
            onClick={(e) => e.stopPropagation()}
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse') {
                setOpen(true);
              }
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === 'mouse' && !pinned) {
                setOpen(false);
              }
            }}
            className={`fixed z-50 max-h-[calc(100dvh-24px)] overflow-y-auto rounded-xl border p-3 text-left text-xs leading-relaxed ${
              coords ? 'ff-popover-enter' : ''
            }`}
            style={{
              top: coords ? `${coords.top}px` : '-9999px',
              left: coords ? `${coords.left}px` : '-9999px',
              width: coords ? `${coords.width}px` : '268px',
              visibility: coords ? 'visible' : 'hidden',
              transformOrigin: coords
                ? `${coords.originX}px ${coords.placement === 'top' ? 'bottom' : 'top'}`
                : 'center bottom',
              backgroundColor: 'var(--ff-tooltip-bg)',
              borderColor: 'var(--ff-border-strong)',
              color: 'var(--ff-tooltip-text)',
              boxShadow: 'var(--ff-shadow-popover)',
              ['--ff-pop-y' as string]: coords?.placement === 'top' ? '5px' : '-5px',
            }}
          >
            {children}
          </div>,
          document.body
        )}
    </div>
  );
};
