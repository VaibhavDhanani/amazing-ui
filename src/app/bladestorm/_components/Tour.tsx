"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import styles from "./Tour.module.css";

export interface TourStep {
  /** Value of the `data-tour` attribute to spotlight; omit for a centred card. */
  target?: string;
  title: string;
  body: ReactNode;
}

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const PAD = 8; // spotlight padding around the target
const GAP = 18; // distance between spotlight and card
const CARD_W = 340;
const MOBILE = 720;

const sameRect = (a: Rect | null, b: Rect | null) =>
  !!a && !!b && Math.abs(a.top - b.top) < 0.5 && Math.abs(a.left - b.left) < 0.5 &&
  Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5;

/**
 * A lightweight guided tour: dims the page, spotlights one element per step and
 * shows an explanation card beside it. Navigation is controlled by the parent
 * so it can open panels/sections before a step is shown.
 */
export default function Tour(props: {
  steps: TourStep[];
  step: number;
  onStep: (i: number) => void;
  onClose: () => void;
}) {
  const { steps, step, onStep, onClose } = props;
  const current = steps[step];
  const [rect, setRect] = useState<Rect | null>(null);
  const [cardH, setCardH] = useState(220);
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  const cardRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const last = step === steps.length - 1;

  // Track the target every frame: sections expand and the sidebar slides in, so it moves.
  useEffect(() => {
    let raf = 0;
    let prev: Rect | null = null;
    const tick = () => {
      const el = current.target ? document.querySelector(`[data-tour="${current.target}"]`) : null;
      let next: Rect | null = null;
      if (el) {
        const r = el.getBoundingClientRect();
        next = { top: r.top, left: r.left, width: r.width, height: r.height };
      }
      if (!sameRect(prev, next) && (prev || next)) {
        prev = next;
        setRect(next);
      }
      setViewport((v) => (v.w === window.innerWidth && v.h === window.innerHeight ? v : { w: window.innerWidth, h: window.innerHeight }));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [current.target]);

  // Bring the target into view (after the section has had a frame to expand).
  useEffect(() => {
    if (!current.target) return;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        document
          .querySelector(`[data-tour="${current.target}"]`)
          ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [current.target, step]);

  useLayoutEffect(() => {
    if (cardRef.current) setCardH(cardRef.current.offsetHeight);
    nextRef.current?.focus({ preventScroll: true });
  }, [step]);

  // Keyboard: arrows / Enter to move, Esc to skip.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (last) onClose();
        else onStep(step + 1);
      } else if (e.key === "ArrowLeft" && step > 0) {
        e.preventDefault();
        onStep(step - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, last, onStep, onClose]);

  // ---- placement
  const vw = viewport.w || 1200;
  const vh = viewport.h || 800;
  const spot = rect && current.target
    ? { top: rect.top - PAD, left: rect.left - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 }
    : null;

  let cardStyle: React.CSSProperties;
  if (!spot) {
    cardStyle = { left: Math.max(16, (vw - CARD_W) / 2), top: Math.max(16, (vh - cardH) / 2) };
  } else if (vw < MOBILE) {
    // Small screens: dock to whichever edge the target isn't near.
    const targetLow = spot.top + spot.height / 2 > vh / 2;
    cardStyle = targetLow ? { left: 12, right: 12, top: 12 } : { left: 12, right: 12, bottom: 12 };
  } else {
    const clampTop = (t: number) => Math.min(Math.max(16, t), vh - cardH - 16);
    if (spot.left - GAP - CARD_W >= 16) {
      // Left of the target (the sidebar lives on the right).
      cardStyle = { left: spot.left - GAP - CARD_W, top: clampTop(spot.top + spot.height / 2 - cardH / 2) };
    } else if (spot.left + spot.width + GAP + CARD_W <= vw - 16) {
      cardStyle = { left: spot.left + spot.width + GAP, top: clampTop(spot.top) };
    } else {
      // Below (or above) the target.
      const below = spot.top + spot.height + GAP;
      cardStyle = {
        left: Math.min(Math.max(16, spot.left), vw - CARD_W - 16),
        top: below + cardH <= vh - 16 ? below : clampTop(spot.top - GAP - cardH),
      };
    }
  }

  return (
    <div className={styles.layer} data-tour-layer>
      {/* Blocks clicks on the canvas/controls while the tour is open. */}
      <div className={spot ? styles.blocker : `${styles.blocker} ${styles.dim}`} onClick={(e) => e.stopPropagation()} />
      {spot && <div className={styles.spotlight} style={spot} aria-hidden />}

      <div
        ref={cardRef}
        className={styles.card}
        style={cardStyle}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
      >
        <div className={styles.progress} aria-hidden>
          <div className={styles.progressFill} style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
        </div>
        <div className={styles.count}>
          Step {step + 1} of {steps.length}
        </div>
        <h2 id="tour-title" className={styles.title}>
          {current.title}
        </h2>
        <div id="tour-body" className={styles.body}>
          {current.body}
        </div>
        <div className={styles.footer}>
          <button className={styles.skip} onClick={onClose}>
            {last ? "Close" : "Skip tour"}
          </button>
          <div className={styles.nav}>
            {step > 0 && (
              <button className={styles.back} onClick={() => onStep(step - 1)}>
                Back
              </button>
            )}
            <button ref={nextRef} className={styles.next} onClick={() => (last ? onClose() : onStep(step + 1))}>
              {last ? "Start playing" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
