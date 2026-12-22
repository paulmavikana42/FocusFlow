/**
 * @file src/components/HelpTooltip.tsx
 * @description Infobulle contextuelle (`?`) rendue via `createPortal` dans `document.body`
 * pour éviter tout découpage (`overflow: hidden`) dans les cartes parentes.
 * Supporte le survol souris, l'épinglage au clic/touch, la fermeture via `Escape`/clic extérieur
 * et le repositionnement automatique dans les bornes du viewport.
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
    const measuredHeight = tooltipRef.current?.offsetHeight ?? 130;

    let top = rect.top - measuredHeight - gap;
    if (top < margin) {
      const belowTop = rect.bottom + gap;
      if (belowTop + measuredHeight <= vh - margin) {
        top = belowTop;
      } else {
        top = Math.max(margin, vh - measuredHeight - margin);
      }
    }

    setCoords({ top, left, width });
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

    const handleReposition = () => {
      updatePosition();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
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
        className="relative flex h-[17px] w-[17px] shrink-0 items-center justify-center rounded-full border text-[10px] font-bold leading-none transition hover:border-violet-400/60 hover:text-violet-300 focus-visible:outline-2 focus-visible:outline-violet-400 before:absolute before:-inset-2 before:content-['']"
        style={{
          backgroundColor: open ? 'rgba(124, 58, 237, 0.22)' : 'var(--ff-subtle-surface)',
          borderColor: open ? 'rgba(139, 92, 246, 0.55)' : 'var(--ff-border)',
          color: open ? '#C4B5FD' : 'var(--ff-text-muted)',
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
            className="fixed z-50 rounded-xl border p-3 text-left text-xs leading-relaxed shadow-2xl backdrop-blur-xl"
            style={{
              top: coords ? `${coords.top}px` : '-9999px',
              left: coords ? `${coords.left}px` : '-9999px',
              width: coords ? `${coords.width}px` : '260px',
              visibility: coords ? 'visible' : 'hidden',
              backgroundColor: 'var(--ff-tooltip-bg)',
              borderColor: 'rgba(139, 92, 246, 0.35)',
              color: 'var(--ff-tooltip-text)',
            }}
          >
            {children}
          </div>,
          document.body
        )}
    </div>
  );
};
