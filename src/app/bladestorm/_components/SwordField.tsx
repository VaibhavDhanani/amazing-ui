"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
import { DEFAULTS, fileName, fromHash, fromJSON, toHash, toJSON } from "../_lib/settings-io";
import { DEFAULT_NAME, MAX_NAME, cleanName } from "../_lib/text";
import Tour, { type TourStep } from "./Tour";
import styles from "./SwordField.module.css";


const MODES: { key: Mode; label: string; hint: string }[] = [
  { key: "swarm", label: "Swarm", hint: "They orbit and flock around the cursor · Hold to gather · Release to unleash" },
  { key: "linear", label: "Linear", hint: "They fly straight at the cursor, group by group · Hold to gather · Release to fire in sequence" },
  { key: "snake", label: "Snake", hint: "They trace your exact path nose-to-tail (try One by one) · Hold to gather · Release to fire" },
  { key: "formation", label: "Formation", hint: "They hold a formation around the cursor · Click to fire in sequence" },
  { key: "name", label: "Name", hint: "They swirl in and spell a name · Type yours in the panel · Click to scatter it" },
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

type SectionId = "share" | "colors" | "mode" | "name" | "snake" | "launch" | "shape" | "formation" | "background" | "tuning";

// Number keys keep the original ten modes (1–9, 0); Name is picked by writing a name.
const KEY_MODES = MODES.filter((m) => m.key !== "name");

const DEFAULT_OPEN: Record<SectionId, boolean> = {
  share: false,
  colors: true,
  mode: true,
  name: true,
  snake: true,
  launch: false,
  shape: false,
  formation: true,
  background: false,
  tuning: true,
};

const labelOf = <K extends string>(list: readonly { key: K; label: string }[], key: K) =>
  list.find((o) => o.key === key)?.label ?? key;

const GUIDE_KEY = "bladestorm:guide-seen";

/** One-time guided tour. `section` opens that sidebar section before the step shows. */
const GUIDE: (TourStep & { section?: SectionId; panel?: boolean })[] = [
  {
    title: "Welcome to Bladestorm",
    body: (
      <>
        <p>Thousands of glowing blades that follow your cursor.</p>
        <p>This quick tour (about a minute) shows what every control does. You can replay it any time with the <b>Guide</b> button.</p>
      </>
    ),
  },
  {
    target: "header",
    title: "Your cursor leads",
    body: (
      <>
        <p>Move the mouse and the swords follow.</p>
        <p>This line always tells you what your mouse does in the current mode, e.g. <b>hold to gather</b>, <b>release to fire</b>, or <b>click for a shockwave</b>.</p>
      </>
    ),
  },
  {
    target: "colors",
    section: "colors",
    panel: true,
    title: "Colors",
    body: <p>Pick a palette. It recolors every sword and tints the animated background to match.</p>,
  },
  {
    target: "mode",
    section: "mode",
    panel: true,
    title: "Mode: how they move",
    body: (
      <>
        <ul>
          <li><b>Swarm, Linear, Snake</b> follow you. Hold to gather, release to fire.</li>
          <li><b>Formation</b> holds a shape around the cursor.</li>
          <li><b>Name</b> spells out a name you type.</li>
          <li><b>Rain, Snow, Meteor, Fountain, Tornado</b> are environments; click for a shockwave.</li>
          <li><b>Gravity</b> makes them orbit you; hold to push them away.</li>
        </ul>
        <p>Snake mode adds its own controls: wave height, length, slither speed, spacing and thickness. Shortcut: keys <kbd>1</kbd>–<kbd>9</kbd> and <kbd>0</kbd>.</p>
      </>
    ),
  },
  {
    target: "name",
    section: "name",
    panel: true,
    title: "Write a name",
    body: (
      <>
        <p>Type any name and press <b>Write</b>. Every blade swirls in from around the screen and spells it out, in whatever shape and colors you picked.</p>
        <p>Click to scatter it and it comes back together. <b>Copy link</b> shares it with the name included.</p>
      </>
    ),
  },
  {
    target: "launch",
    section: "launch",
    panel: true,
    title: "Launch: together or in sequence",
    body: (
      <>
        <ul>
          <li><b>All at once</b>: every sword reacts together.</li>
          <li><b>Groups</b>: they move and fire in waves.</li>
          <li><b>One by one</b>: a single file stream.</li>
        </ul>
        <p><b>Delay</b> is the pause between groups; <b>Group</b> is how many swords are in each.</p>
      </>
    ),
  },
  {
    target: "shape",
    section: "shape",
    panel: true,
    title: "Shape",
    body: (
      <p>
        Choose what flies: swords, kunai, arrows, hearts, snowflakes and more. Some move on their own: shuriken spin,
        butterflies and birds flap, petals tumble. <b>Mixed</b> uses a bit of everything.
      </p>
    ),
  },
  {
    target: "formation",
    section: "formation",
    panel: true,
    title: "Formation",
    body: (
      <>
        <p>The shape the swords make in <b>Formation</b> mode, and whenever you <b>hold the mouse</b> in Swarm, Linear or Snake.</p>
        <p>Pick a classic shape or an anime-inspired emblem, then release (or click) to fire them all.</p>
      </>
    ),
  },
  {
    target: "background",
    section: "background",
    panel: true,
    title: "Background",
    body: <p>Animated backdrops, from a starry night to synthwave. <b>Backdrop</b> sets their brightness. They stay put; only the swords follow your cursor.</p>,
  },
  {
    target: "tuning",
    section: "tuning",
    panel: true,
    title: "Tuning",
    body: (
      <ul>
        <li><b>Count</b>: how many (up to 4,000). Lower it if things feel slow.</li>
        <li><b>Speed</b>: how fast everything moves.</li>
        <li><b>Size</b>: how big each shape is.</li>
        <li><b>Trail</b>: length of the light streaks (0 turns them off).</li>
        <li><b>Glow</b>: strength of the bloom.</li>
      </ul>
    ),
  },
  {
    target: "share",
    section: "share",
    panel: true,
    title: "Save & share",
    body: (
      <>
        <p>The page link always contains your current settings, so <b>Copy link</b> shares exactly what you see and a reload keeps it.</p>
        <p><b>Download JSON</b> saves a preset file, <b>Import JSON</b> loads one back, and <b>Reset</b> returns to the defaults.</p>
      </>
    ),
  },
  {
    target: "handle",
    panel: true,
    title: "Hide the panel",
    body: (
      <p>
        Click this tab or press <kbd>H</kbd> to slide the controls away for a clean view. Each section header also
        collapses on click, and <b>Expand all</b> / <b>Collapse all</b> are at the top.
      </p>
    ),
  },
  {
    target: "guide",
    panel: true,
    title: "You're all set",
    body: <p>Replay this tour any time with <b>Guide</b>. Now go make a storm.</p>,
  },
];

const SHAPE_OPTIONS: { key: ShapeKey; label: string }[] = [
  ...SHAPES.map((s) => ({ key: s.key as ShapeKey, label: s.label })),
  { key: "mixed", label: "Mixed" },
];

export default function SwordField() {
  const stageRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const engineRef = useRef<SwordEngine | null>(null);
  const [settings, setSettings] = useState<SwordSettings>(DEFAULTS);
  const [fps, setFps] = useState(0);
  const [panelOpen, setPanelOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<SectionId, boolean>>(DEFAULT_OPEN);
  const toggle = (id: SectionId) => setOpen((o) => ({ ...o, [id]: !o[id] }));
  const [tourStep, setTourStep] = useState<number | null>(null);
  const tourActive = useRef(false);
  useEffect(() => {
    tourActive.current = tourStep !== null;
  }, [tourStep]);

  // Open whatever a step points at before showing it.
  const goToStep = useCallback((i: number) => {
    const st = GUIDE[i];
    if (st.panel) setPanelOpen(true);
    if (st.section) setOpen((o) => (o[st.section!] ? o : { ...o, [st.section!]: true }));
    setTourStep(i);
  }, []);
  const closeTour = useCallback(() => {
    setTourStep(null);
    try {
      localStorage.setItem(GUIDE_KEY, "1");
    } catch {
      /* storage blocked: the tour may show again next visit */
    }
  }, []);

  // ---- Save & share
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const statusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const hashReady = useRef(false);

  const flash = useCallback((msg: string) => {
    setShareStatus(msg);
    if (statusTimer.current) clearTimeout(statusTimer.current);
    statusTimer.current = setTimeout(() => setShareStatus(null), 2600);
  }, []);
  useEffect(() => () => {
    if (statusTimer.current) clearTimeout(statusTimer.current);
  }, []);

  // Apply settings from the link (#mode=snake&...) on load and when the hash is edited.
  useEffect(() => {
    // A link describes a whole setup: anything it doesn't mention is a default.
    const apply = (initial: boolean) => {
      const fromLink = fromHash(window.location.hash);
      if (Object.keys(fromLink).length) setSettings({ ...DEFAULTS, ...fromLink });
      else if (!initial) setSettings(DEFAULTS); // hash cleared by hand
      hashReady.current = true;
    };
    const onHashChange = () => apply(false);
    const raf = requestAnimationFrame(() => apply(true));
    window.addEventListener("hashchange", onHashChange);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("hashchange", onHashChange);
    };
  }, []);

  // Keep the link in sync with the current settings (debounced; no history entries).
  useEffect(() => {
    if (!hashReady.current) return;
    const id = setTimeout(() => {
      const hash = toHash(settings);
      const url = `${window.location.pathname}${window.location.search}${hash ? `#${hash}` : ""}`;
      if (url !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
        window.history.replaceState(window.history.state, "", url);
      }
    }, 250);
    return () => clearTimeout(id);
  }, [settings]);

  const shareUrl = () => {
    const hash = toHash(settings);
    return `${window.location.origin}${window.location.pathname}${hash ? `#${hash}` : ""}`;
  };
  const copyLink = async () => flash((await copyText(shareUrl())) ? "Link copied" : "Couldn't copy; use the address bar");
  const copyJSON = async () => flash((await copyText(toJSON(settings))) ? "JSON copied" : "Couldn't copy to clipboard");
  const downloadJSON = () => {
    const blob = new Blob([toJSON(settings)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName(settings);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    flash(`Saved ${fileName(settings)}`);
  };
  const importJSON = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-importing the same file
    if (!file) return;
    if (file.size > 100_000) {
      flash("That file is too large to be a settings file");
      return;
    }
    const parsed = fromJSON(await file.text());
    if (!parsed) {
      flash("That isn't a Bladestorm settings file");
      return;
    }
    setSettings({ ...DEFAULTS, ...parsed });
    flash(`Loaded ${Object.keys(parsed).length} settings from ${file.name}`);
  };
  const resetSettings = () => {
    setSettings(DEFAULTS);
    flash("Back to defaults");
  };

  // First visit: start the tour once the swords have had a moment to appear.
  useEffect(() => {
    let seen = false;
    try {
      seen = localStorage.getItem(GUIDE_KEY) === "1";
    } catch {
      /* storage blocked: treat as first visit */
    }
    if (seen) return;
    const id = setTimeout(() => goToStep(0), 1200);
    return () => clearTimeout(id);
  }, [goToStep]);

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

  // Centre the name in the space the header and panel leave free. On narrow screens the
  // open panel covers everything, so the name uses the full width under it.
  useEffect(() => {
    const update = () => {
      const panel = panelRef.current;
      const header = headerRef.current;
      const W = window.innerWidth;
      let right = panelOpen && panel ? W - panel.offsetLeft : 0;
      if (right > W * 0.5) right = 0;
      const top = header ? header.offsetTop + header.offsetHeight : 0;
      engineRef.current?.setInsets({ left: 0, right, top, bottom: 0 });
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [panelOpen, settings.mode]);

  const writeName = () => {
    const text = cleanName(nameRef.current?.value ?? "").trim();
    if (settings.mode === "name" && text === settings.text) engineRef.current?.replayName();
    else setSettings((s) => ({ ...s, text, mode: "name" }));
  };

  // Keyboard shortcuts: 1-5 modes, H toggles the panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (tourActive.current) return; // the tour owns the keyboard while open
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      const idx = e.key === "0" ? 9 : Number(e.key) - 1;
      if (idx >= 0 && idx < KEY_MODES.length) setSettings((s) => ({ ...s, mode: KEY_MODES[idx].key }));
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

      <header ref={headerRef} className={styles.header} data-tour="header">
        <h1 className={styles.title}>Bladestorm</h1>
        <p className={styles.hint}>{error ?? hint}</p>
        <p className={styles.fps}>{fps} fps · H to {panelOpen ? "hide" : "show"} controls</p>
      </header>

      <aside ref={panelRef} className={panelOpen ? styles.panel : `${styles.panel} ${styles.panelHidden}`} aria-label="Controls">
        <button
          className={styles.handle}
          data-tour="handle"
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
              <button className={styles.guideBtn} onClick={() => goToStep(0)} data-tour="guide" title="Replay the guided tour">
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
                  <circle cx="6" cy="6" r="5.2" fill="none" stroke="currentColor" strokeWidth="1.2" />
                  <path d="M4.6 4.6a1.5 1.5 0 1 1 2.1 1.4c-.45.2-.7.5-.7 1v.3" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                  <circle cx="6" cy="8.9" r=".7" fill="currentColor" />
                </svg>
                Guide
              </button>
              <button className={styles.textBtn} onClick={() => setAll(true)}>Expand all</button>
              <button className={styles.textBtn} onClick={() => setAll(false)}>Collapse all</button>
            </div>
          </div>

          <Section id="share" title="Save & share" summary="Link · JSON" open={open.share} onToggle={toggle}>
            <div className={styles.actions}>
              <button className={styles.actionPrimary} onClick={copyLink}>Copy link</button>
              <button className={styles.action} onClick={copyJSON}>Copy JSON</button>
              <button className={styles.action} onClick={downloadJSON}>Download JSON</button>
              <button className={styles.action} onClick={() => fileRef.current?.click()}>Import JSON</button>
              <button className={styles.action} onClick={resetSettings}>Reset</button>
            </div>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={importJSON} />
            <p className={shareStatus ? styles.shareStatus : styles.shareNote} role="status" aria-live="polite">
              {shareStatus ?? "The page link updates as you change settings."}
            </p>
          </Section>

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

          <Section id="name" title="Name" summary={settings.text || DEFAULT_NAME} open={open.name} onToggle={toggle}>
            <form
              className={styles.nameForm}
              onSubmit={(e) => {
                e.preventDefault();
                writeName();
              }}
            >
              <input
                ref={nameRef}
                key={settings.text}
                className={styles.nameInput}
                defaultValue={settings.text}
                maxLength={MAX_NAME}
                placeholder="Type a name"
                aria-label="Name to write"
                autoComplete="off"
                spellCheck={false}
              />
              <button type="submit" className={styles.actionPrimary}>
                Write
              </button>
            </form>
            <p className={styles.shareNote}>
              {settings.mode === "name"
                ? "Press Write again to replay it. Click anywhere to scatter it."
                : "Switches to Name mode and spells it in your current shape."}
            </p>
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

      {tourStep !== null && <Tour steps={GUIDE} step={tourStep} onStep={goToStep} onClose={closeTour} />}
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
    <section className={`${styles.section} ${accent ? styles.sectionAccent : ""}`} data-tour={id}>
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

/** Clipboard write with a fallback for browsers/contexts without the async API. */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}
