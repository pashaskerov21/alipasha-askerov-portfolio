"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent as RPointerEvent, type RefObject, useCallback } from "react";
import Link from "next/link";
import { createRange, type Game as GameId, type Hit, type GroupId, type Hud, type Phase, type RangeEngine, type Result } from "./engine";
import { AIMS, ALIVES, COUNTS, PLAYER_HP, WAR_HP, aimById, type Aim } from "./battle";
import Deploy from "./Deploy";
import { ARMY, GARRISON, FILLERS, SPARES, SIDE, SQUAD, STAGES, REAR } from "./formations";
import { MODES, ROUNDS, WEAPONS, modeById, weaponById, type AmmoId, type ModeId, type OpticId, type RoundSecs, type Weapon, type WeaponId } from "./weapons";
import BattleReport from "./BattleReport";
import type { News } from "./battle";
import s from "./range.module.css";

/** a media query as state (null on the server) */
const useMedia = (q: string) =>
  useSyncExternalStore(
    (cb) => { const m = matchMedia(q); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); },
    () => matchMedia(q).matches,
    () => null,
  );
// a mouse (pointer lock) and room for the HUD; or a touch screen, held sideways, with on-screen buttons
const DESKTOP = "(hover: hover) and (pointer: fine) and (min-width: 900px)";
const TOUCH = "(pointer: coarse)";

/** on a phone: the whole screen, turned sideways and held there (Android; iOS lets a page do neither) */
type Orient = ScreenOrientation & { lock?: (o: "landscape") => Promise<void> };
const canFull = () => typeof document !== "undefined" && !!document.documentElement.requestFullscreen;
const landscape = () => {
  const d = document.documentElement;
  if (document.fullscreenElement || !d.requestFullscreen) return;
  d.requestFullscreen({ navigationUI: "hide" })
    .then(() => (screen.orientation as Orient).lock?.("landscape"))
    .catch(() => { /* refused: the player turns the phone */ });
};

const pad = (n: number) => String(n).padStart(2, "0");
const clock = (t: number) => `${pad(Math.floor(t / 60))}:${pad(Math.floor(t % 60))}.${Math.floor((t * 10) % 10)}`;
const pct = (x: number) => `${Math.round(x * 100)}%`;
/** how hard the muzzle climbs per shot */
const recoilLabel = (w: Weapon) => (w.recoil.up < 0.007 ? "Low" : w.recoil.up < 0.009 ? "Medium" : "High");
/** Playground 01 — Range: a particle firing range, shot with real rifle models. */
export default function Range() {
  const desktop = useMedia(DESKTOP);
  const touch = useMedia(TOUCH);
  if (desktop === null || touch === null) return <main className={s.root} />;
  if (touch) return <Game touch />;
  if (!desktop) {
    return (
      <main className={s.root}>
        <div className={s.note}>
          <p className={s.kicker}>Playground — 01</p>
          <h1 className={s.title}>Range</h1>
          <p>The range needs a wider window. Make it larger, or open it on a phone held sideways.</p>
          <Link href="/" className={s.back}>← Back to the site</Link>
        </div>
      </main>
    );
  }
  return <Game touch={false} />;
}

/**
 * On a phone, over the round: a thumb anywhere drags the view; on the left, the trigger (hold for auto;
 * slide it to steer while firing); on the right, the sight and the reload; top left, pause and sound.
 */
function Pad({ eng, hud, muted }: { eng: RefObject<RangeEngine | null>; hud: Hud; muted: boolean }) {
  const looks = useRef(new Map<number, { x: number; y: number; fire: boolean; stick?: boolean }>());
  const knob = useRef<HTMLElement | null>(null);
  const base = useRef<DOMRect | null>(null);
  /** the stick: where the thumb is against the centre of its ring, as -1 to 1 each way (a dead zone at rest) */
  const steer = (cx: number, cy: number) => {
    const r = base.current;
    if (!r) return;
    const R = r.width / 2 - 14;
    let dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > R) { dx *= R / len; dy *= R / len; }
    if (knob.current) knob.current.style.transform = `translate(${dx}px, ${dy}px)`;
    const k = (v: number) => (Math.abs(v) < 0.18 ? 0 : v);
    eng.current?.stick(k(dx / R), k(dy / R));
  };
  const release = () => { if (knob.current) knob.current.style.transform = ""; eng.current?.stick(0, 0); };
  const [fire, setFire] = useState(false);
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const act = (e.target as HTMLElement).closest<HTMLElement>("[data-act]")?.dataset.act;
    const en = eng.current;
    if (!en) return;
    if (act === "aim") return en.toggleAim();
    if (act === "reload") return en.reloadNow();
    if (act === "pause") return en.pause();
    if (act === "mute") return en.toggleMute();
    if (act === "crouch") return en.toggleCrouch();
    if (act === "jump") return en.jump();
    if (act === "grenade") return en.grenade();
    if (act === "gun") return en.toggleGun();
    if (act === "order") { const o = (e.target as HTMLElement).closest<HTMLElement>("[data-order]")!.dataset.order!; return en.order(o === "auto" ? "auto" : (+o as 1 | 2 | 3 | 4)); }
    if (act === "group") return en.selectGroup((e.target as HTMLElement).closest<HTMLElement>("[data-group]")!.dataset.group as GroupId);
    if (act === "join") { en.trigger(false); en.stick(0, 0); return en.join(); }
    e.currentTarget.setPointerCapture(e.pointerId);
    // the stick: a thumb on it moves the shooter, and does not turn the view
    const stick = act === "stick";
    looks.current.set(e.pointerId, { x: e.clientX, y: e.clientY, fire: act === "fire", stick });
    if (stick) { base.current = e.currentTarget.querySelector("[data-act=stick]")!.getBoundingClientRect(); steer(e.clientX, e.clientY); }
    if (act === "fire") { en.trigger(true); setFire(true); }
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const p = looks.current.get(e.pointerId);
    if (!p) return;
    if (p.stick) return steer(e.clientX, e.clientY);
    eng.current?.touchLook(e.clientX - p.x, e.clientY - p.y);
    p.x = e.clientX; p.y = e.clientY;
  };
  const up = (e: RPointerEvent<HTMLDivElement>) => {
    const p = looks.current.get(e.pointerId);
    looks.current.delete(e.pointerId);
    if (p?.stick) release();
    if (p?.fire && ![...looks.current.values()].some((x) => x.fire)) { eng.current?.trigger(false); setFire(false); }
  };
  return (
    <div className={s.pad} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div className={s.padTop}>
        <button type="button" data-act="pause" aria-label="Pause">
          <svg viewBox="0 0 16 16" aria-hidden="true"><rect className={s.solid} x="3.5" y="2.5" width="3" height="11" /><rect className={s.solid} x="9.5" y="2.5" width="3" height="11" /></svg>
        </button>
        <button type="button" data-act="mute" aria-label={muted ? "Sound off" : "Sound on"} aria-pressed={!muted}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path className={s.solid} d="M2 6h3l4-3.5v11L5 10H2z" />
            {muted ? <path d="M11 6l4 4M15 6l-4 4" /> : <path d="M11 5.5a3.5 3.5 0 0 1 0 5M12.8 3.5a6 6 0 0 1 0 9" />}
          </svg>
        </button>
      </div>
      {/* right thumb, from the bottom: fire, the sight (small) above it, the reload above that; the crouch beside the sight */}
      {hud.mates >= 0 && <button type="button" data-act="join" className={s.padJoin}>{hud.spec ? "Join fight" : "Command"}</button>}
      <div className={s.padRight} hidden={hud.spec || hud.gun === "on"}>
        <button type="button" data-act="reload" className={s.padReload} aria-label="Reload" data-busy={hud.reloading ? "" : undefined} disabled={hud.infinite || (!hud.reloading && hud.ammo >= hud.mag)}>
          {/* a curved rifle magazine, a round showing at its lips */}
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path className={s.solid} d="M10.4 1.8c.5-.5 2.7-.5 3.2 0V4h-3.2z" />
            <path className={s.solid} d="M7.6 5h8.8l1.3 7.3 2.1 7.9-6.6 2.3-2.7-8.6z" />
            <path className={s.cut} d="M9.4 9.2l7.6-.4M10.6 13l7.3-.9" />
          </svg>
        </button>
        <button type="button" data-act="aim" className={s.padAim} aria-label="Aim" aria-pressed={hud.aim}>
          {/* a scope's reticle: the ring, four posts that stop short of the centre, the dot */}
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="8.5" /><path d="M12 1.5v6M12 16.5v6M1.5 12h6M16.5 12h6" />
            <circle className={s.solid} cx="12" cy="12" r="1.6" />
          </svg>
        </button>
        <button type="button" data-act="fire" className={`${s.padFire}`} aria-pressed={fire} aria-label="Fire">
        {/* a round: the bullet, the case, the rim */}
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path className={s.solid} d="M12 1.5c-2.1 1.7-3.2 4.2-3.2 7.2v1.1h6.4V8.7c0-3-1.1-5.5-3.2-7.2z" />
          <path className={s.solid} d="M8.8 11.2h6.4v8.6H8.8z" /><path className={s.solid} d="M8 20.8h8v1.7H8z" />
        </svg>
      </button>
      </div>
      {hud.battle && !hud.spec && hud.gun !== "on" && (
        <button type="button" data-act="crouch" className={s.padCrouch} aria-pressed={hud.crouch} aria-label="Crouch">
          {/* a figure ducking behind cover: head low and forward, back bent, knees up, a ground line */}
          <svg viewBox="0 0 24 24" aria-hidden="true" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <circle className={s.solid} cx="15.5" cy="6.4" r="2.3" />
            <path d="M13 10.2l-4.6 3.4 5.4.4M13.8 14l-.6 4.2M17 11.2l-3-.6M4 20.5h16" />
          </svg>
        </button>
      )}
      {hud.battle && !hud.spec && hud.gun !== "on" && (
        <button type="button" data-act="jump" className={s.padJump} aria-label="Jump">
          <svg viewBox="0 0 24 24" aria-hidden="true" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 12l6-6 6 6M6 19l6-6 6 6" /></svg>
        </button>
      )}
      {hud.mates >= 0 && !hud.spec && (
        <button type="button" data-act="grenade" className={s.padNade} aria-label="Grenade" disabled={!hud.grenades}>
          <svg viewBox="0 0 24 24" aria-hidden="true" strokeWidth="2" strokeLinecap="round">
            <circle className={s.solid} cx="11" cy="15" r="6.5" /><path className={s.solid} d="M8.5 5.5h5v3.4h-5z" /><path d="M13.5 6.5c3 0 4.5 2 4.5 5" />
          </svg>
          <b>{hud.grenades}</b>
        </button>
      )}
      {hud.mates >= 0 && hud.spec && (
        <CommandBar hud={hud} touch />
      )}
      {hud.gun !== "none" && !hud.spec && <button type="button" data-act="gun" className={s.padGun}>{hud.gun === "on" ? `Leave gun · heat ${hud.heat}%` : "Take the gun"}</button>}
      {/* left thumb: the fire button over the stick */}
      <div className={s.padLeft}>
        <button type="button" data-act="fire" hidden={hud.spec} className={`${s.padFire}`} aria-pressed={fire} aria-label="Fire">
        {/* a round: the bullet, the case, the rim */}
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path className={s.solid} d="M12 1.5c-2.1 1.7-3.2 4.2-3.2 7.2v1.1h6.4V8.7c0-3-1.1-5.5-3.2-7.2z" />
          <path className={s.solid} d="M8.8 11.2h6.4v8.6H8.8z" /><path className={s.solid} d="M8 20.8h8v1.7H8z" />
        </svg>
      </button>
        {hud.battle && <div data-act="stick" className={s.stick} role="presentation"><i ref={(el) => { knob.current = el; }} /></div>}
      </div>
    </div>
  );
}

const SENS_KEY = "range:touch-sens";
/** the commander's panel: the group your orders go to, and the stage to send it to */
const GROUP_LIST: [GroupId, string, string][] = [["army", "Army", "Z"], ["reserve", "Reserve", "X"], ["house", "House", "V"], ["all", "All", "B"]];
function CommandBar({ hud, touch }: { hud: Hud; touch?: boolean }) {
  return (
    <div className={s.cmd} data-touch={touch ? "" : undefined}>
      <div className={s.cmdRow}>
        {GROUP_LIST.map(([id, label, key], i) => (
          <button key={id} type="button" data-act="group" data-group={id} aria-pressed={hud.group === id}>
            {!touch && <kbd>{key}</kbd>}{label}{i < 3 && hud.groups[i] ? <i>{hud.groups[i].n}{hud.groups[i].stage > 1 ? ` · ${hud.groups[i].stage}` : ""}</i> : null}
          </button>
        ))}
      </div>
      <div className={s.cmdRow}>
        {STAGES.map((label, i) => <button key={label} type="button" data-act="order" data-order={i + 1}>{!touch && <kbd>{i + 1}</kbd>}{label}</button>)}
        <button type="button" data-act="order" data-order="auto">{!touch && <kbd>5</kbd>}Auto</button>
      </div>
    </div>
  );
}


const readSens = () => {
  try { const v = Number(localStorage.getItem(SENS_KEY)); return v >= 0.3 && v <= 3 ? v : 1; } catch { return 1; }
};

/** the look sensitivity on a phone: 0.3× to 3× the default */
function Sens({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <label className={`${s.opt} ${s.sens}`}>
      <span>Sensitivity</span>
      <div>
        <input type="range" min={0.3} max={3} step={0.1} value={value} onChange={(e) => onChange(Number(e.target.value))} />
        <output>{value.toFixed(1)}×</output>
      </div>
    </label>
  );
}

function Game({ touch }: { touch: boolean }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const hudRef = useRef<HTMLDivElement>(null);
  const eng = useRef<RangeEngine | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [load, setLoad] = useState(0);
  const [hud, setHud] = useState<Hud>({ ammo: 30, mag: 30, score: 0, streak: 0, mult: 1, time: 0, reloading: false, aim: false, hits: 0, heads: 0, shown: 0, left: 0, shots: 0, infinite: false, battle: false, hp: PLAYER_HP, hurt: 0, hurtDir: 0, foes: 0, kills: 0, grenades: 4, gun: "none", heat: 0, crouch: false, mates: -1, spec: false, commander: false, group: "army", groups: [] });
  const [hits, setHits] = useState<Hit[]>([]);
  const [count, setCount] = useState<number | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [best, setBest] = useState(0);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [weapon, setWeapon] = useState<WeaponId>("ak74");
  // the scopes are shelved for now: the rifle is aimed over its own iron sights
  const optic: OpticId = "iron";
  const [secs, setSecs] = useState<RoundSecs>(60);
  const [mode, setMode] = useState<ModeId>("medium");
  const [ammoMode, setAmmoMode] = useState<AmmoId>("limited");
  // the battleground tab: 1 vs N, how many are on the field at once, how well they shoot
  const [game, setGame] = useState<GameId>("range");
  const [bCount, setBCount] = useState<number>(50);
  const [bMode, setBMode] = useState<"solo" | "war">("solo");
  const [bWatch, setBWatch] = useState(false);

  const [planning, setPlanning] = useState(false);
  const [bAlive, setBAlive] = useState<number>(12);
  const [bAim, setBAim] = useState<Aim>("veteran");
  const [sheet, setSheet] = useState(false); // the settings menu on a phone
  /** a team battle: the last few lines of what is happening */
  const [news, setNews] = useState<(News & { id: number })[]>([]);
  const newsId = useRef(0);
  const mapRef = useCallback((el: HTMLCanvasElement | null) => { eng.current?.minimap(el); }, []);
  const [marker, setMarker] = useState<{ id: number; head: boolean } | null>(null);
  useEffect(() => {
    const e = createRange(cv.current!, hudRef.current!, {
      phase: setPhase,
      load: setLoad,
      hud: setHud,
      hit: (h) => {
        setHits((l) => [...l.slice(-4), h]);
        setMarker({ id: h.id, head: h.head });
        setTimeout(() => setHits((l) => l.filter((x) => x.id !== h.id)), 950);
      },
      count: setCount,
      news: (n) => {
        const id = ++newsId.current;
        setNews((l) => [...l.slice(-1), { ...n, id }]);
        setTimeout(() => setNews((l) => l.filter((x) => x.id !== id)), 3000);
      },
      result: setResult,
      best: setBest,
      muted: setMuted,
      error: setError,
    }, touch);
    eng.current = e;
    if (process.env.NODE_ENV === "development") (window as unknown as { __range?: RangeEngine }).__range = e;
    return () => {
      e.dispose(); eng.current = null;
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, [touch]);

  // a phone turned upright mid-round: the round waits
  const portrait = useMedia("(orientation: portrait)") === true && touch;
  useEffect(() => { if (portrait) eng.current?.pause(); }, [portrait]);

  // the armory's choices go to the engine as they change
  useEffect(() => {
    eng.current?.configure({ weapon, optic, secs, mode, ammo: ammoMode, game, battle: { total: bMode === "war" ? SIDE : bCount, alive: bAlive, aim: bAim, war: bMode === "war", watch: bMode === "war" && bWatch } });
  }, [weapon, optic, secs, mode, ammoMode, game, bCount, bMode, bWatch, bAlive, bAim]);
  // on a phone: how fast a thumb turns the view, kept between visits
  const [sens, setSens] = useState(readSens);
  useEffect(() => {
    eng.current?.setLookSpeed(sens);
    try { localStorage.setItem(SENS_KEY, String(sens)); } catch { /* private mode: not kept */ }
  }, [sens]);
  const sensRow = touch && <Sens value={sens} onChange={setSens} />;
  // a photo shown whole as a poster target: read, cropped and kept in the browser only
  const fileRef = useRef<HTMLInputElement>(null);
  const [face, setFace] = useState(false);
  const pickFace = (f: File | null) => {
    if (!f) { eng.current?.setFace(null); setFace(false); return; }
    const url = URL.createObjectURL(f), img = new Image();
    img.onload = () => { eng.current?.setFace(img); setFace(true); URL.revokeObjectURL(url); };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  };
  const w = weaponById(weapon);
  const md = modeById(mode);
  const battle = game === "battle";
  const clearRound = !battle && secs < 0, infinite = ammoMode === "infinite";
  const aimNow = aimById(bAim);

  const maxHp = bMode === "war" ? WAR_HP : PLAYER_HP;
  const setupLine = battle
    ? `${w.name} · ${bMode === "war" ? `${SIDE} vs ${SIDE}` : `1 vs ${bCount} · ${aimNow.label}`}${infinite ? " · ∞" : ""}`
    : `${w.name} · ${md.label} · ${secs > 0 ? secs + "s" : clearRound ? "fun" : "free play"}${infinite ? " · ∞" : ""}`;
  const ammoRow = (
    <div className={s.opt}>
      <span>Ammo</span>
      <div>
        <button type="button" aria-pressed={!infinite} onClick={() => setAmmoMode("limited")}>Limited</button>
        <button type="button" aria-pressed={infinite} onClick={() => setAmmoMode("infinite")}>Infinite</button>
      </div>
      <p>{infinite ? "No reloads" : "A magazine, then a reload"}</p>
    </div>
  );
  // the settings: inline in the armory on a desktop, in the gear menu on a phone
  const rows = battle ? (
    <>
      <div className={s.opt}>
        <span>Mode</span>
        <div>
          <button type="button" aria-pressed={bMode === "solo"} onClick={() => setBMode("solo")}>1 vs {bCount}</button>
          <button type="button" aria-pressed={bMode === "war"} onClick={() => setBMode("war")}>Team battle</button>
        </div>
        <p>{bMode === "war"
          ? `${SIDE} a side, everyone alike: ${WAR_HP} health, a round takes 10, a head shot 20. Clear their headquarters and hold it for 10 seconds.`
          : `You: ${PLAYER_HP} health · each foe: 10 · your round drops a foe, theirs takes 5 from you · every hit gives some health back`}</p>
      </div>
      {bMode === "war" ? (
        <>
          <div className={s.opt}>
            <span>You are</span>
            <div>
              <button type="button" aria-pressed={!bWatch} onClick={() => setBWatch(false)}>Soldier</button>
              <button type="button" aria-pressed={bWatch} onClick={() => setBWatch(true)}>Commander</button>
            </div>
            <p>{bWatch ? "Watch from above; join the fight when you like" : "In front of your house, with your army"}</p>
          </div>
        </>
      ) : (
        <div className={s.opt}>
          <span>Foes</span>
          <div>{COUNTS.map((n) => <button key={n} type="button" aria-pressed={bCount === n} onClick={() => setBCount(n)}>{n}</button>)}</div>
          <p>How many come for you in all</p>
        </div>
      )}
      {bMode !== "war" && (
        <>
          <div className={s.opt}>
            <span>At once</span>
            <div>{ALIVES.map((n) => <button key={n} type="button" aria-pressed={bAlive === n} onClick={() => setBAlive(n)}>{n}</button>)}</div>
            <p>On the field together; more step out as they fall</p>
          </div>
          <div className={s.opt}>
            <span>Their aim</span>
            <div>{AIMS.map((a) => <button key={a.id} type="button" aria-pressed={bAim === a.id} onClick={() => setBAim(a.id)}>{a.label}</button>)}</div>
            <p>{aimNow.note}</p>
          </div>
        </>
      )}
      {ammoRow}
      {sensRow}
    </>
  ) : (
    <>
      <div className={s.opt}>
        <span>Difficulty</span>
        <div>{MODES.map((m) => <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>{m.label}</button>)}</div>
        <p>{md.note}</p>
      </div>
      <div className={s.opt}>
        <span>Round</span>
        <div>{ROUNDS.map((r) => <button key={r} type="button" aria-pressed={secs === r} onClick={() => setSecs(r)}>{r > 0 ? r + "s" : r === 0 ? "Free" : "Fun"}</button>)}</div>
        {secs === 0 && <p>No timer · the score is not kept</p>}
        {clearRound && <p>Every plate stands until you hit it · against the clock · {md.label.toLowerCase()} reach</p>}
      </div>
      {ammoRow}
      <div className={s.opt}>
        <span>Target photo</span>
        <div>
          <button type="button" onClick={() => fileRef.current?.click()}>{face ? "Change" : "Upload"}</button>
          {face && <button type="button" onClick={() => pickFace(null)}>Remove</button>}
        </div>
        <p className={s.faceNote}>Own photo or one you have consent for. It stays in your browser.</p>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { pickFace(e.target.files?.[0] ?? null); e.target.value = ""; }} />
      </div>
      {sensRow}
    </>
  );
  const specList = (
    <dl className={s.spec}>
      <div><dt>Calibre</dt><dd>{w.caliber}</dd></div>
      <div><dt>Rate of fire</dt><dd>{w.rpm} rpm</dd></div>
      <div><dt>Magazine</dt><dd>{w.mag} rounds</dd></div>
      <div><dt>Reload</dt><dd>{w.reload.toFixed(1)} s<i> · {w.reloadEmpty.toFixed(2).replace(/0$/, "")} s empty</i></dd></div>
      <div><dt>Recoil</dt><dd>{recoilLabel(w)}<i> · {w.recoil.side < 0.0022 ? "steady" : w.recoil.side > 0.0033 ? "wanders" : "some drift"}</i></dd></div>
      <div><dt>Aim speed</dt><dd>{Math.round(200 * w.handling)} ms<i> · {w.handling < 0.9 ? "fast" : w.handling > 1.2 ? "slow" : "standard"}</i></dd></div>
    </dl>
  );
  const bestRow = (battle || secs !== 0) && <p className={s.best}>{clearRound ? "Best time" : "Best"} · {setupLine} <b>{clearRound ? (best ? clock(best) : "—") : best.toLocaleString("en-US")}</b></p>;
  const inRound = phase === "countdown" || phase === "live" || phase === "paused";
  const go = () => { if (touch) landscape(); setPlanning(false); setResult(null); eng.current?.start(); };
  // a team battle goes by way of the map: pick where your troops stand, then Go
  const start = () => { if (battle && bMode === "war") { if (touch) landscape(); setPlanning(true); } else go(); };
  const resume = () => { if (touch) landscape(); eng.current?.resume(); };

  return (
    <main className={s.root} data-phase={phase} data-optic={optic} data-touch={touch ? "" : undefined}>
      <canvas ref={cv} className={s.canvas} aria-label="The range" />

      {/* ───── HUD ───── */}
      <div ref={hudRef} className={s.hud} data-on={inRound ? "" : undefined} aria-hidden={!inRound}>
        <div className={s.cross} data-aim={hud.aim ? "" : undefined}><i /><i /><i /><i /></div>
        {marker && <div key={marker.id} className={s.marker} data-head={marker.head ? "" : undefined}><i /><i /></div>}
        <div className={s.vignette} />

        <div className={s.topBar}>
          <span>{battle ? "Battleground" : "Range"} · {setupLine}</span>
          <b className={s.time}>{battle || secs !== 0 ? clock(hud.time) : "Free"}</b>
          <span className={s.score}>
            <b>{hud.score.toLocaleString("en-US")}</b>
            <i data-on={hud.mult > 1 ? "" : undefined}>×{hud.mult} · streak {hud.streak}</i>
          </span>
        </div>
        <dl className={s.tally} aria-label="Plates">
          <div><dt>Hit</dt><dd>{hud.hits}</dd></div>
          <div data-head=""><dt>Head</dt><dd>{hud.heads}</dd></div>
          <div><dt>Shots</dt><dd>{hud.shots}</dd></div>
          {clearRound && <div><dt>Left</dt><dd>{hud.left}</dd></div>}
          {/* (a team battle shows both sides in the bar across the top instead) */}
          {battle && hud.mates < 0 && <div data-head=""><dt>Foes</dt><dd>{hud.foes}</dd></div>}
        </dl>
        {hud.mates >= 0 && (() => {
          const mine = hud.mates + (hud.spec ? 0 : 1);
          return (
            <div className={s.sides} aria-label="The two sides">
              <span>Yours <b>{mine}</b></span>
              <div><i style={{ transform: `scaleX(${mine / Math.max(1, mine + hud.foes)})` }} /></div>
              <span><b>{hud.foes}</b> Theirs</span>
            </div>
          );
        })()}
        {hud.mates >= 0 && (
          <>
            <canvas ref={mapRef} className={s.minimap} width={260} height={392} aria-hidden="true" />
            <div className={s.news} role="status">{news.map((n) => <p key={n.id} data-tone={n.tone}>{n.text}</p>)}</div>
          </>
        )}
        {hud.spec && <div className={s.fallen} data-cmd={hud.commander ? "" : undefined}><b>{hud.commander ? "Commander" : "You fell"}</b><span>{touch ? "Stick to fly, drag to look" : "W A S D to fly, Space up, Ctrl down"} · {hud.commander ? (touch ? "Join when ready" : "F to join") : `${hud.mates} of yours left · ${touch ? "Join fight" : "F"} to take a place`}</span></div>}
        {!touch && hud.mates >= 0 && !hud.spec && <div className={s.nades}><kbd>G</kbd>Grenade × {hud.grenades}</div>}
        {!touch && hud.mates >= 0 && hud.spec && <CommandBar hud={hud} />}
        {!touch && hud.gun !== "none" && !hud.spec && <div className={s.gunPrompt}><kbd>E</kbd>{hud.gun === "on" ? <>Leave gun · heat {hud.heat}%<i style={{ width: `${hud.heat}%` }} /></> : "Machine gun"}</div>}
        {!touch && hud.mates >= 0 && <div className={s.stepOut}><kbd>F</kbd>{hud.spec ? "Join the fight" : "Command"}</div>}
        {battle && !hud.spec && (
          <>
            <div className={s.health} data-low={hud.hp <= maxHp * 0.3 ? "" : undefined}>
              <div className={s.healthTop}><span>Health</span><em>/ {maxHp}</em></div>
              <b>{hud.hp}</b>
              <div className={s.healthBar}><i style={{ transform: `scaleX(${Math.max(0, hud.hp) / maxHp})` }} /></div>
            </div>
            {hud.hurt > 0 && <div key={hud.hurt} className={s.hurt}><i style={{ "--a": `${hud.hurtDir}rad` } as CSSProperties} /></div>}
            {hud.hp <= maxHp * 0.3 && hud.hp > 0 && <div className={s.dying} />}
          </>
        )}
        <div className={s.ammo} hidden={hud.spec || hud.gun === "on"} data-low={!hud.infinite && hud.ammo <= 5 ? "" : undefined}>
          <b>{hud.infinite ? "∞" : hud.reloading ? "··" : pad(hud.ammo)}</b>{!hud.infinite && <span>/ {hud.mag}</span>}
          <i>{hud.infinite ? w.caliber : hud.reloading ? "Reloading" : hud.ammo === 0 ? (touch ? "Reload" : "Press R") : w.caliber}</i>
        </div>
        <div className={s.pops}>
          {hits.map((h) => (
            <p key={h.id} data-head={h.head ? "" : undefined}>
              <b>+{h.points}</b> {h.head ? "Head" : "Body"} · {h.dist} m{h.mult > 1 && <> · ×{h.mult}</>}{!!h.heal && <> · +{h.heal} HP</>}
            </p>
          ))}
        </div>
        {count !== null && <div key={count} className={s.count}>{count === 0 ? "Go" : count}</div>}
        {!touch && <button type="button" className={s.mute} onClick={() => eng.current?.toggleMute()} tabIndex={-1}>{muted ? "Sound off" : "Sound on"} · M</button>}
      </div>
      {touch && inRound && phase !== "paused" && <Pad eng={eng} hud={hud} muted={muted} />}

      {planning && <Deploy onGo={go} onBack={() => setPlanning(false)} />}

      {/* ───── loading a rifle: the old one is gone, this shows until the new one is in ───── */}
      {phase === "loading" && !error && (
        <div className={s.loader} role="status" aria-live="polite">
          <span className={s.kicker}>Loading {w.name}</span>
          <div className={s.loaderBar}><i style={{ transform: `scaleX(${Math.max(0.02, load)})` }} /></div>
          <b>{Math.round(load * 100)}%</b>
        </div>
      )}

      {/* ───── armory ───── */}
      {(phase === "armory" || phase === "loading") && (
        <div className={s.armory}>
          <header className={s.bar}>
            <Link href="/" className={s.back}>← Back to the site</Link>
            <span>Playground — 01</span>
            <span>Drag the rifle to turn it</span>
          </header>

          <section className={s.panel}>
            <div className={s.tabs} role="tablist" aria-label="Game">
              <button type="button" role="tab" aria-selected={!battle} onClick={() => setGame("range")}>Range</button>
              <button type="button" role="tab" aria-selected={battle} onClick={() => setGame("battle")}>Battleground</button>
            </div>
            <p className={s.kicker}>{battle ? "Battleground" : "Range"}</p>
            <h1 className={s.title}>{battle ? (bMode === "war" ? <>{SIDE} vs {SIDE}.</> : <>1 vs {bCount}.</>) : <>Steel at 8 to {md.reach} m.</>}</h1>
            <p className={s.lede}>
              {battle && bMode === "war"
                ? `Two headquarters, ${SIDE} a side: ${ARMY / SQUAD} squads of ${SQUAD} in your army, ${REAR} behind the rear walls, ${GARRISON.length} in the house with ${FILLERS.length} to fill the walls and ${SPARES.length} for the guns. Send the army, the reserve and the house to the stages of the field; support comes up behind your house. The enemy commands itself. Clear their headquarters and hold it, or drop them all.`
                : battle
                ? `The foes run out of the far end and shoot back, and they do not stop. You have ${PLAYER_HP} health, each of them 10, your round drops a foe, theirs takes 5 from you. Strafe, and crouch (Ctrl) behind the low walls; every hit you land gives some health back.`
                : "A particle firing range. Pop-up steel rises near and far; the head plate scores double. Hit in a row to raise the multiplier."}
            </p>

            <ul className={s.weapons}>
              {WEAPONS.map((x) => (
                <li key={x.id}>
                  <button type="button" aria-pressed={weapon === x.id} onClick={() => setWeapon(x.id)}>
                    <b>{x.name}</b>
                    <span>{x.kind}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className={s.side}>
            {!touch && specList}

            {touch ? null : rows}
            {!touch && bestRow}
            <div className={s.go}>
              {touch && (
                <button type="button" className={s.gear} aria-label="Settings" aria-expanded={sheet} onClick={() => setSheet(true)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8z" />
                    <path d="M10.3 2.5h3.4l.5 2.4c.5.2 1 .4 1.4.8l2.3-.8 1.7 3-1.8 1.6c.1.5.1 1.1 0 1.6l1.8 1.6-1.7 3-2.3-.8c-.4.3-.9.6-1.4.8l-.5 2.4h-3.4l-.5-2.4c-.5-.2-1-.4-1.4-.8l-2.3.8-1.7-3 1.8-1.6a5 5 0 0 1 0-1.6L4.4 8.9l1.7-3 2.3.8c.4-.4.9-.6 1.4-.8z" />
                  </svg>
                </button>
              )}
              <button type="button" className={s.start} disabled={phase !== "armory"} onClick={start}>
                {phase === "loading" ? `Loading ${Math.round(load * 100)}%` : <>Start <span>→</span></>}
              </button>
            </div>
            {error && <p className={s.error}>{error}</p>}
          </section>

          <footer className={s.foot}>
            {touch ? (
              <ul className={s.keys}>
                <li><kbd>Drag</kbd> aim</li>
                <li><kbd>Fire</kbd> hold · slide to steer</li>
                <li><kbd>Aim</kbd> sight</li>
                <li><kbd>R</kbd> reload</li>
              </ul>
            ) : (
              <ul className={s.keys}>
                <li><kbd>Mouse</kbd> aim</li>
                <li><kbd>Left</kbd> fire · hold for auto</li>
                <li><kbd>Right</kbd> sight</li>
                <li><kbd>R</kbd> reload</li>
                {battle && <li><kbd>W A S D</kbd> move</li>}
                {battle && <li><kbd>Space</kbd> jump</li>}
                {battle && bMode === "war" && <li><kbd>G</kbd> grenade</li>}
                {battle && bMode === "war" && <li><kbd>E</kbd> balcony gun</li>}
                {battle && <li><kbd>Shift</kbd> or <kbd>Ctrl</kbd> crouch · <kbd>C</kbd> toggle</li>}
                <li><kbd>Esc</kbd> pause</li>
              </ul>
            )}
            {w.credit && (
              <p className={s.credit}>
                Rifle: <a href={w.credit.url} target="_blank" rel="noreferrer">{w.credit.title}</a> by {w.credit.author} · {w.credit.license}
              </p>
            )}
          </footer>
        </div>
      )}

      {/* ───── settings (phone) ───── */}
      {touch && sheet && (phase === "armory" || phase === "loading") && (
        <div className={s.sheet} role="dialog" aria-label="Settings" onClick={(e) => { if (e.target === e.currentTarget) setSheet(false); }}>
          <div className={s.sheetBox}>
            <header>
              <b>Settings</b>
              <button type="button" aria-label="Close" onClick={() => setSheet(false)}>
                <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" /></svg>
              </button>
            </header>
            <div className={s.sheetRows}>{rows}{specList}{bestRow}</div>
          </div>
        </div>
      )}

      {/* ───── paused ───── */}
      {phase === "paused" && (
        <div className={s.modal}>
          <p className={s.kicker}>Paused</p>
          <h2 className={s.title}>{battle ? (hud.spec ? "Watching · " : hud.hp + " health · ") + hud.foes + " left" : secs > 0 ? clock(hud.time) + " left" : clearRound ? clock(hud.time) + " · " + hud.left + " left" : "Free play"}</h2>
          {sensRow && <div className={s.pauseSens}>{sensRow}</div>}
          <div className={s.actions}>
            <button type="button" className={s.start} onClick={resume}>Resume <span>→</span></button>
            <button type="button" className={s.ghost} onClick={() => eng.current?.armory()}>Quit to the armory</button>
          </div>
          {error && <p className={s.error}>{error}</p>}
        </div>
      )}

      {/* ───── result ───── */}
      {phase === "over" && result && (
        <div className={s.modal}>
          <p className={s.kicker}>{result.battle ? (result.battle.won ? "Victory" : "Defeated") : "Round over"} · {setupLine}</p>
          <h2 className={s.title}>{result.clear ? clock(result.time) : result.score.toLocaleString("en-US")}{result.isBest && <em>New best</em>}</h2>
          <dl className={s.stats}>
            {result.battle ? (
              <>
                <div><dt>Foes down</dt><dd>{result.battle.kills}<i>of {result.battle.total}</i></dd></div>
                {result.battle.war && <div><dt>Your side</dt><dd>{result.battle.war.left}<i>of {result.battle.war.of}{result.battle.war.fell ? " · you fell" : ""}</i></dd></div>}
                <div><dt>Health left</dt><dd>{result.battle.hp}<i>{result.battle.taken} rounds hit you</i></dd></div>
                <div><dt>Time</dt><dd>{clock(result.time)}</dd></div>
              </>
            ) : (
              <div><dt>Plates hit</dt><dd>{result.hits}<i>of {result.shown} that stood up</i></dd></div>
            )}
            <div><dt>Headshots</dt><dd>{result.heads}<i>{pct(result.headRate)} of the hits</i></dd></div>
            <div><dt>Accuracy</dt><dd>{pct(result.accuracy)}<i>{result.hits} hits · {result.shots} shots</i></dd></div>
            {!result.clear && <div><dt>Best streak</dt><dd>{result.bestStreak}</dd></div>}
            {!result.clear && <div><dt>Longest hit</dt><dd>{result.longest} m</dd></div>}
            {/* (a battleground result already shows its kills above) */}
            <div><dt>{result.clear ? "Best time" : "Best"}</dt><dd>{result.clear ? (result.best ? clock(result.best) : "—") : result.best.toLocaleString("en-US")}</dd></div>
          </dl>
          {result.battle?.war?.report && <BattleReport report={result.battle.war.report} />}
          <div className={s.actions}>
            <button type="button" className={s.start} onClick={start}>Retry <span>→</span></button>
            <button type="button" className={s.ghost} onClick={() => eng.current?.armory()}>Change setup</button>
            <Link href="/" className={s.ghost}>Back to the site</Link>
          </div>
          {error && <p className={s.error}>{error}</p>}
        </div>
      )}

      {/* ───── a phone held upright ───── */}
      {portrait && (
        <div className={s.rotate}>
          <svg viewBox="0 0 64 64" aria-hidden="true"><rect x="22" y="10" width="20" height="36" /><path d="M14 52a22 22 0 0 0 36 0M50 52l-1-7M50 52l-7 0" /></svg>
          <p className={s.kicker}>Range</p>
          <h2 className={s.title}>Turn your phone sideways.</h2>
          <p>The range plays in landscape, with the fire button on the left and the sight on the right.</p>
          {canFull() && <button type="button" className={s.start} onClick={landscape}>Full screen <span>→</span></button>}
          <Link href="/" className={s.back}>← Back to the site</Link>
        </div>
      )}
    </main>
  );
}
