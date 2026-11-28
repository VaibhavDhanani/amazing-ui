"use client";

import { useEffect, useRef, useState } from "react";
import {
  MAX_SWORDS,
  MAX_TRAIL,
  SwordEngine,
  type Launch,
  type Mode,
  type SwordSettings,
} from "../_lib/engine";
import { PALETTES, type PaletteKey } from "../_lib/palettes";
import { SHAPES, type ShapeKey } from "../_lib/shapes";
import { CLASSIC_FORMATIONS, FORMATIONS } from "../_lib/formations";
import { EMBLEMS } from "../_lib/emblems";
import { BACKGROUNDS } from "../_lib/backgrounds";
import styles from "./SwordField.module.css";

const DEFAULTS: SwordSettings = {
  count: 600,
  trail: 14,
  size: 1,
  glow: 0.75,
  speed: 1,
  mode: "linear",
  formation: "sunburst",
  launch: "groups",
  groupSize: 20,
  delay: 70,
  palette: "jade",
  shape: "sword",
  background: "night",
  bgLevel: 1,
  wave: 45,
  wavelength: 260,
  slither: 4,
  spacing: 12,
  thickness: 2,
};

const MODES: { key: Mode; label: string; hint: string }[] = [
  { key: "swarm", label: "Swarm", hint: "They orbit and flock around the cursor · Hold to gather · Release to unleash" },
  { key: "linear", label: "Linear", hint: "They fly straight at the cursor, group by group · Hold to gather · Release to fire in sequence" },
  { key: "snake", label: "Snake", hint: "They trace your exact path nose-to-tail (try One by one) · Hold to gather · Release to fire" },
  { key: "formation", label: "Formation", hint: "They hold a formation around the cursor · Click to fire in sequence" },
  { key: "rain", label: "Rain", hint: "Move to part the rain and steer the wind · Click for a shockwave" },
  { key: "snow", label: "Snow", hint: "Drifting, swaying snowfall · Move to push it around · Click for a shockwave" },
  { key: "meteor", label: "Meteor", hint: "Meteor showers streak across in bursts · Move to deflect them · Click for a shockwave" },
  { key: "fountain", label: "Fountain", hint: "They spray up from the cursor and arc back down · Click for a shockwave" },
  { key: "tornado", label: "Tornado", hint: "A spinning funnel rises from the cursor · Click for a shockwave" },
  { key: "gravity", label: "Gravity", hint: "They orbit the cursor like planets · Hold to push them away" },
];

const LAUNCHES: { key: Launch; label: string }[] = [
  { key: "all", label: "All at once" },
  { key: "groups", label: "Groups" },
  { key: "single", label: "One by one" },
];

type SectionId = "colors" | "mode" | "snake" | "launch" | "shape" | "formation" | "background" | "tuning";

const DEFAULT_OPEN: Record<SectionId, boolean> = {
  colors: true,
  mode: true,
  snake: true,
  launch: false,
  shape: false,
  formation: true,
  background: false,
  tuning: true,
};

const labelOf = <K extends string>(list: readonly { key: K; label: string }[], key: K) =>
  list.find((o) => o.key === key)?.label ?? key;

const SHAPE_OPTIONS: { key: ShapeKey; label: string }[] = [
  ...SHAPES.map((s) => ({ key: s.key as ShapeKey, label: s.label })),
  { key: "mixed", label: "Mixed" },
];

export default function SwordField() {
  const stageRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<SwordEngine | null>(null);
  const [settings, setSettings] = useState<SwordSettings>(DEFAULTS);
  const [fps, setFps] = useState(0);
  const [panelOpen, setPanelOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<SectionId, boolean>>(DEFAULT_OPEN);
  const toggle = (id: SectionId) => setOpen((o) => ({ ...o, [id]: !o[id] }));
  const setAll = (v: boolean) =>
    setOpen((o) => Object.fromEntries(Object.keys(o).map((k) => [k, v])) as Record<SectionId, boolean>);

  // Mount the engine once; settings are pushed in the next effect.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    let engine: SwordEngine;
    try {
      engine = new SwordEngine(stage, DEFAULTS, { cursorEl: cursorRef.current, onFps: setFps });
    } catch (e) {
      console.error(e);
      queueMicrotask(() => setError("WebGL isn't available in this browser."));
      return;
    }
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setSettings(settings);
  }, [settings]);

  // Keyboard shortcuts: 1-5 modes, H toggles the panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      const idx = e.key === "0" ? 9 : Number(e.key) - 1;
      if (idx >= 0 && idx < MODES.length) setSettings((s) => ({ ...s, mode: MODES[idx].key }));
      if (e.key.toLowerCase() === "h") setPanelOpen((o) => !o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const set = <K extends keyof SwordSettings>(key: K, value: SwordSettings[K]) =>
    setSettings((s) => ({ ...s, [key]: value }));

  const hint = MODES.find((m) => m.key === settings.mode)?.hint;
  const staggered = settings.launch !== "all";

  return (
    <div className={styles.root}>
      <div ref={stageRef} className={styles.stage} />
      <div ref={cursorRef} className={styles.cursor} aria-hidden />

      <header className={styles.header}>
        <h1 className={styles.title}>Bladestorm</h1>
        <p className={styles.hint}>{error ?? hint}</p>
        <p className={styles.fps}>{fps} fps · H to {panelOpen ? "hide" : "show"} controls</p>
      </header>

      <aside className={panelOpen ? styles.panel : `${styles.panel} ${styles.panelHidden}`} aria-label="Controls">
        <button
          className={styles.handle}
          onClick={() => setPanelOpen((o) => !o)}
          aria-expanded={panelOpen}
          aria-label={panelOpen ? "Hide controls" : "Show controls"}
          title={panelOpen ? "Hide controls (H)" : "Show controls (H)"}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
            <path
              d={panelOpen ? "M5 2l5 5-5 5" : "M9 2L4 7l5 5"}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>

        <div className={styles.panelBody} inert={!panelOpen}>
          <div className={styles.panelHead}>
            <span className={styles.panelTitle}>Controls</span>
            <div className={styles.headActions}>
              <button className={styles.textBtn} onClick={() => setAll(true)}>Expand all</button>
              <button className={styles.textBtn} onClick={() => setAll(false)}>Collapse all</button>
            </div>
          </div>

          <Section id="colors" title="Colors" summary={PALETTES[settings.palette].label} open={open.colors} onToggle={toggle}>
            <div className={styles.swatches} role="radiogroup" aria-label="Palette">
              {(Object.keys(PALETTES) as PaletteKey[]).map((key) => (
                <button
                  key={key}
                  role="radio"
                  aria-checked={settings.palette === key}
                  className={settings.palette === key ? styles.swatchActive : styles.swatch}
                  style={{
                    background: `conic-gradient(${PALETTES[key].colors.join(",")},${PALETTES[key].colors[0]})`,
                  }}
                  onClick={() => set("palette", key)}
                  aria-label={PALETTES[key].label}
                  title={PALETTES[key].label}
                />
              ))}
            </div>
          </Section>

          <Section id="mode" title="Mode" summary={labelOf(MODES, settings.mode)} open={open.mode} onToggle={toggle}>
            <Chips label="Mode" options={MODES} value={settings.mode} onChange={(v) => set("mode", v)} />
          </Section>

          {settings.mode === "snake" && (
            <Section
              id="snake"
              title="Snake movement"
              summary={`wave ${settings.wave}px`}
              open={open.snake}
              onToggle={toggle}
              accent
            >
              <div className={styles.sliders}>
                <Slider label="Wave" min={0} max={160} step={1} value={settings.wave} onChange={(v) => set("wave", v)} format={(v) => `${v}px`} />
                <Slider label="Length" min={60} max={800} step={10} value={settings.wavelength} onChange={(v) => set("wavelength", v)} format={(v) => `${v}px`} />
                <Slider label="Slither" min={0} max={12} step={0.1} value={settings.slither} onChange={(v) => set("slither", v)} format={(v) => v.toFixed(1)} />
                <Slider label="Spacing" min={4} max={40} step={1} value={settings.spacing} onChange={(v) => set("spacing", v)} format={(v) => `${v}px`} />
                <Slider label="Thickness" min={1} max={12} step={1} value={settings.thickness} onChange={(v) => set("thickness", v)} />
              </div>
            </Section>
          )}

          <Section id="launch" title="Launch" summary={labelOf(LAUNCHES, settings.launch)} open={open.launch} onToggle={toggle}>
            <Chips label="Launch" options={LAUNCHES} value={settings.launch} onChange={(v) => set("launch", v)} />
            <div className={styles.sliders}>
              <Slider
                label="Delay"
                min={0}
                max={300}
                step={5}
                value={settings.delay}
                onChange={(v) => set("delay", v)}
                format={(v) => `${v}ms`}
                disabled={!staggered}
              />
              <Slider
                label="Group"
                min={2}
                max={200}
                step={1}
                value={settings.groupSize}
                onChange={(v) => set("groupSize", v)}
                disabled={settings.launch !== "groups"}
              />
            </div>
          </Section>

          <Section id="shape" title="Shape" summary={labelOf(SHAPE_OPTIONS, settings.shape)} open={open.shape} onToggle={toggle}>
            <Chips label="Shape" options={SHAPE_OPTIONS} value={settings.shape} onChange={(v) => set("shape", v)} />
          </Section>

          <Section
            id="formation"
            title="Formation"
            summary={labelOf(FORMATIONS, settings.formation)}
            open={open.formation}
            onToggle={toggle}
          >
            <span className={styles.subLabel}>Classic</span>
            <Chips label="Classic formations" options={CLASSIC_FORMATIONS} value={settings.formation} onChange={(v) => set("formation", v)} />
            <span className={styles.subLabel}>Anime-inspired</span>
            <Chips label="Anime-inspired formations" options={EMBLEMS} value={settings.formation} onChange={(v) => set("formation", v)} />
          </Section>

          <Section
            id="background"
            title="Background"
            summary={labelOf(BACKGROUNDS, settings.background)}
            open={open.background}
            onToggle={toggle}
          >
            <Chips label="Background" options={BACKGROUNDS} value={settings.background} onChange={(v) => set("background", v)} />
            <div className={styles.sliders}>
              <Slider label="Backdrop" min={0} max={2} step={0.05} value={settings.bgLevel} onChange={(v) => set("bgLevel", v)} format={(v) => v.toFixed(2)} />
            </div>
          </Section>

          <Section id="tuning" title="Tuning" summary={`${settings.count} · ${settings.speed.toFixed(1)}×`} open={open.tuning} onToggle={toggle}>
            <div className={styles.sliders}>
              <Slider label="Count" min={50} max={MAX_SWORDS} step={50} value={settings.count} onChange={(v) => set("count", v)} />
              <Slider label="Speed" min={0.2} max={3} step={0.05} value={settings.speed} onChange={(v) => set("speed", v)} format={(v) => `${v.toFixed(2)}×`} />
              <Slider label="Size" min={0.5} max={2.5} step={0.05} value={settings.size} onChange={(v) => set("size", v)} format={(v) => v.toFixed(2)} />
              <Slider label="Trail" min={0} max={MAX_TRAIL} step={1} value={settings.trail} onChange={(v) => set("trail", v)} />
              <Slider label="Glow" min={0} max={2.5} step={0.05} value={settings.glow} onChange={(v) => set("glow", v)} format={(v) => v.toFixed(2)} />
            </div>
          </Section>
        </div>
      </aside>
    </div>
  );
}

function Section(props: {
  id: SectionId;
  title: string;
  summary?: string;
  open: boolean;
  onToggle: (id: SectionId) => void;
  accent?: boolean;
  children: React.ReactNode;
}) {
  const { id, title, summary, open, onToggle, accent, children } = props;
  const bodyId = `section-${id}`;
  return (
    <section className={`${styles.section} ${accent ? styles.sectionAccent : ""}`}>
      <button className={styles.sectionHead} aria-expanded={open} aria-controls={bodyId} onClick={() => onToggle(id)}>
        <span className={styles.sectionTitle}>{title}</span>
        {!open && summary && <span className={styles.sectionSummary}>{summary}</span>}
        <svg className={open ? styles.chevronOpen : styles.chevron} width="12" height="12" viewBox="0 0 12 12" aria-hidden>
          <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div id={bodyId} className={styles.sectionBody}>
          {children}
        </div>
      )}
    </section>
  );
}

function Chips<K extends string>(props: {
  label: string;
  options: readonly { key: K; label: string }[];
  value: string;
  onChange: (v: K) => void;
}) {
  const { label, options, value, onChange } = props;
  return (
    <div className={styles.chips} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.key}
          role="radio"
          aria-checked={value === o.key}
          className={value === o.key ? styles.chipActive : styles.chip}
          onClick={() => onChange(o.key)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Slider(props: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
  disabled?: boolean;
}) {
  const { label, min, max, step, value, onChange, format, disabled } = props;
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <label className={disabled ? `${styles.slider} ${styles.sliderDisabled}` : styles.slider}>
      <span className={styles.sliderLabel}>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ ["--pct" as string]: `${pct}%` }}
      />
      <span className={styles.sliderValue}>{format ? format(value) : value}</span>
    </label>
  );
}
