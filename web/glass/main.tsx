/*
 * The glass layer. The page (index.html + app.js) works on its own with plain
 * controls. This module puts a Liquid Glass control in front of each of them:
 * the plain one stays in the page, hidden, as the single source of truth. The
 * glass one shows what it shows and presses it when pressed. app.js does not
 * know this layer exists.
 *
 * Kit: web/glass/liquid-glass/ (bilalgursen/liquid-glass, MIT), copied verbatim.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";

import "./glass.css";
import { setGlassTempo } from "./liquid-glass/engine";
import { GlassButton } from "./liquid-glass/glass-button";
import { GlassCard } from "./liquid-glass/glass-card";
import { GlassSelect } from "./liquid-glass/glass-select";
import { GlassTabs } from "./liquid-glass/glass-tabs";
import { Switch } from "./liquid-glass/controls/Switch";

/** What `read` says about `el`, read again whenever anything in `el` changes. */
function useWatch<T extends Element>(el: T, read: (el: T) => string): string {
  const subscribe = useCallback(
    (changed: () => void) => {
      const seen = new MutationObserver(changed);
      seen.observe(el, { attributes: true, childList: true, characterData: true, subtree: true });
      return () => seen.disconnect();
    },
    [el],
  );
  return useSyncExternalStore(subscribe, () => read(el));
}

function Markup({ html }: { html: string }) {
  return <span className="contents" dangerouslySetInnerHTML={{ __html: html }} />;
}

/**
 * A plain <button data-glass="clear | tinted">: its label, its icon (the <svg> it shows), pressed and disabled.
 * With data-glass-icon the icon stands alone, and the label is only its name.
 */
function Button({ plain }: { plain: HTMLButtonElement }) {
  const state = useWatch(plain, (el) => {
    const icon = [...el.querySelectorAll("svg")].find((svg) => getComputedStyle(svg).display !== "none");
    return JSON.stringify({
      label: (el.querySelector("[data-i18n]") || el).textContent,
      icon: icon ? icon.outerHTML : "",
      on: el.classList.contains("on"),
      gone: el.hidden,
      disabled: el.disabled,
    });
  });
  const { label, icon, on, gone, disabled } = JSON.parse(state);
  if (gone) return null;
  const tinted = plain.dataset.glass === "tinted" || on;
  const bare = plain.dataset.glassIcon !== undefined;
  return (
    <GlassButton
      size={(plain.dataset.glassSize as "sm" | "md") || "md"}
      material={tinted ? "tinted" : "clear"}
      className={`${tinted ? "glass-accent" : ""} ${bare ? "aspect-square gap-0! px-0!" : ""}`}
      aria-label={bare ? label! : undefined}
      title={bare ? label! : undefined}
      icon={icon ? <Markup html={icon} /> : undefined}
      iconPosition="start"
      aria-pressed={plain.hasAttribute("aria-pressed") ? on : undefined}
      disabled={disabled}
      onClick={() => plain.click()}
    >
      {bare ? null : label}
    </GlassButton>
  );
}

/**
 * The two mode buttons, as tabs with a travelling lens.
 *
 * The first change to a mode keeps the page busy for a second (its model is unpacked and
 * started), and a lens that sets off into that stands still and then jumps. So that first time
 * the lens goes first: the tabs show the choice at once, and the plain button is pressed when
 * the lens has landed. A mode that has been shown before changes at once. If the page does not
 * take the choice, the tabs go back to what it has.
 */
function Modes({ plain }: { plain: HTMLElement }) {
  const state = useWatch(plain, (el) =>
    JSON.stringify({
      name: el.getAttribute("aria-label"),
      options: [...el.querySelectorAll("button")].map((b) => ({ value: b.id, label: b.textContent, on: b.getAttribute("aria-pressed") === "true" })),
    }),
  );
  const { name, options } = JSON.parse(state) as { name: string; options: { value: string; label: string; on: boolean }[] };
  const actual = (options.find((o) => o.on) || options[0]).value;
  const [wanted, setWanted] = useState<string | null>(null);
  const shown = useRef(new Set<string>());
  shown.current.add(actual);

  useEffect(() => {
    if (wanted === null) return;
    if (shown.current.has(wanted)) {
      document.getElementById(wanted)?.click();
      setWanted(null);
      return;
    }
    const host = plain.nextElementSibling?.querySelector("[data-glass-host]");
    let left = false;
    const land = () => {
      seen.disconnect();
      clearTimeout(soon);
      clearTimeout(late);
      document.getElementById(wanted)?.click();
      setWanted(null);
    };
    // The lens is out while the tabs carry data-glass-moving.
    const seen = new MutationObserver(() => {
      if (host!.hasAttribute("data-glass-moving")) left = true;
      else if (left) land();
    });
    if (host) seen.observe(host, { attributes: true, attributeFilter: ["data-glass-moving"] });
    // No lens (no WebGL2, reduced motion): nothing to wait for. And never wait long.
    const soon = setTimeout(() => !left && land(), 120);
    const late = setTimeout(land, LENS_WAIT);
    return () => {
      seen.disconnect();
      clearTimeout(soon);
      clearTimeout(late);
    };
  }, [wanted, plain]);

  return (
    <GlassTabs
      aria-label={name}
      size={(plain.dataset.glassSize as "sm" | "md") || "md"}
      value={wanted ?? actual}
      onValueChange={(id) => id !== (wanted ?? actual) && setWanted(id)}
      options={options.map((o) => ({ value: o.value, label: o.label }))}
    />
  );
}
/** The longest the page waits for the lens before it changes the mode (ms). The lens is out for about a second. */
const LENS_WAIT = 1200;

/**
 * While a select's list hangs from its button, the kit draws one shape on two canvases that meet
 * at the button's box, and lets the button's canvas reach 1 px past that line, under the other
 * (SEAM_OVERLAP in glass-popup.tsx), so that no gap shows between them. In that 1 px the shape's
 * shadow is drawn twice, and it shows as a thin grey box around the button until the two part
 * (the kit's own demo has it). The kit's files stay as they are: each time the kit sets that
 * cut, this takes the 1 px back, so the two canvases meet and neither lies over the other.
 */
function useSeamless(plain: HTMLElement) {
  useEffect(() => {
    const slot = plain.nextElementSibling;
    if (!slot) return;
    // The kit writes its cut only when it changes, and other styles of the canvas far more often.
    // So the cut found here is the kit's, new, unless it is the one last written here (as the
    // browser reads it back): taking 1 px from that one again would never end.
    const mine = new WeakMap<HTMLElement, string>();
    const meet = (canvas: HTMLElement) => {
      const now = canvas.style.clipPath;
      if (now === mine.get(canvas)) return;
      const cut = /^inset\(([^)]*)\)$/.exec(now);
      const v = cut ? cut[1].trim().split(/\s+/).map(parseFloat) : [];
      if (!v.length || v.length > 4 || v.some(Number.isNaN)) return;
      const sides = [v[0], v[1] ?? v[0], v[2] ?? v[0], v[3] ?? v[1] ?? v[0]];
      // 1 px is the kit's overlap. The hair more is for a pressed button: it swells, its canvas is
      // scaled back to stay in place, and what that leaves of rounding (a few 1/100000 px) is
      // enough for the browser to round the cut out to the next whole pixel, on some sides.
      canvas.style.clipPath = `inset(${sides.map((n) => `${n + 1.01}px`).join(" ")})`;
      mine.set(canvas, canvas.style.clipPath);
    };
    const seen = new MutationObserver((changes) => {
      for (const canvas of new Set(changes.map((c) => c.target)))
        if (canvas instanceof HTMLCanvasElement && canvas.parentElement?.hasAttribute("data-glass-anchor")) meet(canvas);
    });
    seen.observe(slot, { subtree: true, attributes: true, attributeFilter: ["style"] });
    return () => seen.disconnect();
  }, [plain]);
}

/** The language <select>. */
function Languages({ plain }: { plain: HTMLSelectElement }) {
  const state = useWatch(plain, (el) =>
    JSON.stringify({
      name: el.getAttribute("aria-label"),
      value: el.value,
      options: [...el.options].map((o) => ({ value: o.value, label: o.textContent })),
    }),
  );
  const { name, options } = JSON.parse(state) as { name: string; value: string; options: { value: string; label: string }[] };
  // A <select>'s value is a property: no mutation tells of it. The page says so with an event.
  const value = useSyncExternalStore(
    (changed) => {
      document.addEventListener("pitchlab-lang", changed);
      return () => document.removeEventListener("pitchlab-lang", changed);
    },
    () => plain.value,
  );
  useSeamless(plain);
  if (!options.length) return null;
  return (
    <GlassSelect
      label={<span className="sr-only">{name}</span>}
      className="glass-lang"
      options={options}
      value={value}
      onValueChange={(next) => {
        if (!next || next === plain.value) return;
        plain.value = next;
        plain.dispatchEvent(new Event("change", { bubbles: true }));
      }}
    />
  );
}

/** A plain <button role="switch">. */
function Toggle({ plain }: { plain: HTMLButtonElement }) {
  const on = useWatch(plain, (el) => el.getAttribute("aria-checked")!) === "true";
  const name = useWatch(plain, (el) => el.getAttribute("aria-label") || "");
  const box = useRef<HTMLSpanElement>(null);
  // The kit names its switch only by a label it draws itself; here the page has drawn one.
  useEffect(() => box.current!.querySelector("[role=switch]")?.setAttribute("aria-label", name), [name]);
  return (
    <span ref={box} className="inline-flex shrink-0">
      <Switch label="" checked={on} color={getComputedStyle(plain).getPropertyValue("--accent").trim()} onChange={() => plain.click()} />
    </span>
  );
}

/**
 * A panel of the page that floats over content (the top bar, the word sheet), as a card of
 * frosted glass around what it already holds. The card takes the panel's classes, and with them
 * its place on the page; the panel itself stops making a box (display: contents). Glass inside a
 * box that is pinned to the viewport never comes to rest: the card has to be the pinned box.
 */
function Panel({ plain }: { plain: HTMLElement }) {
  const inside = useRef<HTMLDivElement>(null);
  const classes = useRef(plain.className.replace(/\bfloat\b/, ""));
  useLayoutEffect(() => {
    const box = inside.current!;
    const card = box.parentElement;
    for (const node of [...plain.childNodes]) if (node !== card) box.append(node);
  }, [plain]);
  return (
    <GlassCard className={classes.current}>
      <div ref={inside} className="contents" />
    </GlassCard>
  );
}

type Skin = { key: number; slot: HTMLElement; node: ReactNode; plain: Element };
let skins: Skin[] = [];
let count = 0;
const listeners = new Set<() => void>();

/**
 * In the extension on Windows the kit gets no WebGL2 and stands on its own CSS look, which it has for browsers
 * without it. There the browser draws with Direct3D, and that takes seconds to compile the kit's
 * shader: the page stood still for 13 s the first time and about 1 s after each start of the
 * browser (Chrome 160, AMD laptop), just when the panel had come up. Compiling it in a worker
 * first does not help enough: the driver still stops everything when the glass is first drawn.
 * The site keeps its glass there: it is opened once and stays, a panel comes and goes.
 */
const flat = location.protocol === "chrome-extension:" && /^win/i.test((navigator as { userAgentData?: { platform: string } }).userAgentData?.platform || navigator.platform);
if (flat) {
  const getContext = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) => RenderingContext | null;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
    return kind === "webgl2" ? null : getContext.call(this, kind, ...rest);
  } as typeof HTMLCanvasElement.prototype.getContext;
}

/** Puts a glass control beside every plain one that asks for it and has none yet; drops those whose plain one has left the page. */
function sweep() {
  let changed = false;
  const live = skins.filter((s) => s.plain.isConnected);
  if (live.length !== skins.length) changed = true;
  skins = live;
  document.querySelectorAll<HTMLElement>("[data-glass]:not([data-glass-on])").forEach((plain) => {
    const kind = plain.dataset.glass;
    if (flat && kind === "switch") return; // the kit's switch has no look without WebGL2: the page's own stays
    plain.dataset.glassOn = "";
    let slot: HTMLElement;
    let node: ReactNode;
    if (kind === "panel") {
      slot = plain;
      node = <Panel plain={plain} />;
    } else {
      slot = document.createElement("span");
      slot.className = "glass-slot";
      plain.after(slot);
      node = kind === "tabs" ? <Modes plain={plain} /> : kind === "switch" ? <Toggle plain={plain as HTMLButtonElement} /> : kind === "select" ? <Languages plain={plain as HTMLSelectElement} /> : <Button plain={plain as HTMLButtonElement} />;
    }
    skins = [...skins, { key: ++count, slot, node, plain }];
    changed = true;
  });
  if (changed) listeners.forEach((tell) => tell());
}

function Layer() {
  const all = useSyncExternalStore(
    (tell) => {
      listeners.add(tell);
      return () => listeners.delete(tell);
    },
    () => skins,
  );
  return all.map((s) => createPortal(s.node, s.slot, String(s.key)));
}

// Glass whose size was changed from outside (a label in another language) is told to measure again.
const sized = new ResizeObserver((entries) => {
  for (const entry of entries) entry.target.dispatchEvent(new Event("glass-measure"));
});
function watchSizes() {
  document.querySelectorAll("[data-glass-host]:not([data-glass-sized])").forEach((host) => {
    host.setAttribute("data-glass-sized", "");
    sized.observe(host);
  });
}

// The kit's quicker tempo: a menu is open within 250 ms and gone within 200, a label changes in 250.
setGlassTempo("quick");

const home = document.createElement("div");
home.hidden = true;
document.body.append(home);
document.documentElement.classList.add("glass-on");
sweep();
new MutationObserver(() => {
  sweep();
  watchSizes();
}).observe(document.body, { childList: true, subtree: true });
createRoot(home).render(<Layer />);
