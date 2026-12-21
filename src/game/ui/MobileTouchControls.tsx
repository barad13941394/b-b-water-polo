import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Hand,
  RefreshCw,
  Send,
  ShieldAlert,
  Target,
  Waves,
  Zap,
} from 'lucide-react';
import {
  CONTROL_BUTTON_IDS,
  CONTROL_BUTTON_META,
  computeJoystickAxes,
  resolveClampedControlPixels,
  type ControlButtonId,
  type ControlLayoutSettings,
} from '../config/SettingsConfig';
import type { TouchInputState } from '../player/PlayerController';
import type { BallHudStatus } from '../scene/ArenaScene';

interface MobileTouchControlsProps {
  controls: ControlLayoutSettings;
  ballStatus: BallHudStatus;
  onTouchInput: (input: TouchInputState) => void;
  onPickupBall: () => void;
  onStartChargeShot: () => void;
  onReleaseChargeShot: () => void;
  onCancelChargeShot: () => void;
  onPassBall: () => void;
  onDropBall: () => void;
  onStealBall: () => void;
  onSwitchPlayer: () => void;
}

type DpadDir = 'up' | 'down' | 'left' | 'right';

interface SafeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export function MobileTouchControls({
  controls,
  ballStatus,
  onTouchInput,
  onPickupBall,
  onStartChargeShot,
  onReleaseChargeShot,
  onCancelChargeShot,
  onPassBall,
  onDropBall,
  onStealBall,
  onSwitchPlayer,
}: MobileTouchControlsProps) {
  const safeProbeRef = useRef<HTMLDivElement | null>(null);
  const joystickBaseRef = useRef<HTMLDivElement | null>(null);

  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));
  const [safeInsets, setSafeInsets] = useState<SafeInsets>({ top: 0, right: 0, bottom: 0, left: 0 });

  // Visual state
  const [stickVisual, setStickVisual] = useState<{ active: boolean; x: number; y: number }>({
    active: false,
    x: 0,
    y: 0,
  });
  const [activeDpadDirs, setActiveDpadDirs] = useState<Record<DpadDir, boolean>>({
    up: false,
    down: false,
    left: false,
    right: false,
  });
  const [heldButtons, setHeldButtons] = useState<Partial<Record<ControlButtonId, boolean>>>({});

  // Multi-touch pointer tracking refs (independent per pointerId)
  const joystickPointerIdRef = useRef<number | null>(null);
  const dpadPointersRef = useRef<Map<number, DpadDir>>(new Map());
  const buttonPointersRef = useRef<Map<number, ControlButtonId>>(new Map());

  const movementAxesRef = useRef<{ forward: number; turn: number }>({ forward: 0, turn: 0 });
  const holdFlagsRef = useRef<{ tread: boolean; sprint: boolean }>({ tread: false, sprint: false });

  const emitTouchState = useCallback(() => {
    const move = movementAxesRef.current;
    const flags = holdFlagsRef.current;
    onTouchInput({
      forward: move.forward,
      turn: move.turn,
      tread: flags.tread,
      sprint: flags.sprint,
    });
  }, [onTouchInput]);

  const measureViewport = useCallback(() => {
    if (typeof window === 'undefined') return;
    const w = window.visualViewport?.width ?? window.innerWidth;
    const h = window.visualViewport?.height ?? window.innerHeight;
    setViewport({ w: Math.max(240, Math.round(w)), h: Math.max(240, Math.round(h)) });

    const probe = safeProbeRef.current;
    if (probe) {
      const style = window.getComputedStyle(probe);
      setSafeInsets({
        top: parseFloat(style.paddingTop) || 0,
        right: parseFloat(style.paddingRight) || 0,
        bottom: parseFloat(style.paddingBottom) || 0,
        left: parseFloat(style.paddingLeft) || 0,
      });
    }
  }, []);

  useEffect(() => {
    measureViewport();
    window.addEventListener('resize', measureViewport, { passive: true });
    window.addEventListener('orientationchange', measureViewport, { passive: true });
    window.visualViewport?.addEventListener('resize', measureViewport, { passive: true });
    return () => {
      window.removeEventListener('resize', measureViewport);
      window.removeEventListener('orientationchange', measureViewport);
      window.visualViewport?.removeEventListener('resize', measureViewport);
    };
  }, [measureViewport]);

  const resetAllTouchInputs = useCallback(() => {
    joystickPointerIdRef.current = null;
    dpadPointersRef.current.clear();
    buttonPointersRef.current.clear();
    movementAxesRef.current = { forward: 0, turn: 0 };
    holdFlagsRef.current = { tread: false, sprint: false };
    setStickVisual({ active: false, x: 0, y: 0 });
    setActiveDpadDirs({ up: false, down: false, left: false, right: false });
    setHeldButtons({});
    onCancelChargeShot();
    onTouchInput({ forward: 0, turn: 0, tread: false, sprint: false });
  }, [onCancelChargeShot, onTouchInput]);

  // Clear active touch inputs cleanly on unmount, mode switch, or tab backgrounding
  useEffect(() => {
    const onBlur = () => resetAllTouchInputs();
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('blur', onBlur);
      onTouchInput({ forward: 0, turn: 0, tread: false, sprint: false });
    };
  }, [onTouchInput, resetAllTouchInputs]);

  // Responsive scale factor keeps controls comfortable on narrow portrait & short landscape phones
  const minDim = Math.min(viewport.w, viewport.h);
  const compactScale = Math.min(1.0, Math.max(0.74, minDim / 430));

  // ---------- 360° Analog Virtual Joystick ----------
  const joystickDiameter = Math.max(88, Math.round(112 * controls.joystick.size * compactScale));
  const joystickHalf = joystickDiameter / 2;
  const joystickMaxRadius = Math.max(24, joystickHalf - 16);
  const joystickCenter = resolveClampedControlPixels(
    controls.joystick.x,
    controls.joystick.y,
    viewport.w,
    viewport.h,
    joystickHalf,
    joystickHalf,
    safeInsets,
  );

  const updateJoystickFromEvent = (clientX: number, clientY: number) => {
    const baseEl = joystickBaseRef.current;
    if (!baseEl) return;
    const rect = baseEl.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const dx = clientX - cx;
    const dy = clientY - cy;

    const axes = computeJoystickAxes(
      dx,
      dy,
      joystickMaxRadius,
      controls.joystick.deadZone,
      controls.joystick.sensitivity,
    );

    movementAxesRef.current = { forward: axes.forward, turn: axes.turn };
    setStickVisual({ active: true, x: axes.stickX, y: axes.stickY });
    emitTouchState();
  };

  const handleJoystickDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (joystickPointerIdRef.current !== null) return;
    joystickPointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Safe fallback
    }
    updateJoystickFromEvent(e.clientX, e.clientY);
  };

  const handleJoystickMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (joystickPointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    updateJoystickFromEvent(e.clientX, e.clientY);
  };

  const handleJoystickEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (joystickPointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    joystickPointerIdRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    movementAxesRef.current = { forward: 0, turn: 0 };
    setStickVisual({ active: false, x: 0, y: 0 });
    emitTouchState();
  };

  // ---------- 4-Way Simultaneous Direction Pad ----------
  const dpadBtnSize = Math.max(44, Math.round(46 * controls.dpad.size * compactScale));
  const dpadGap = Math.round(controls.dpad.spacing);
  const dpadTotalSize = dpadBtnSize * 3 + dpadGap * 2;
  const dpadHalf = dpadTotalSize / 2;
  const dpadCenter = resolveClampedControlPixels(
    controls.dpad.x,
    controls.dpad.y,
    viewport.w,
    viewport.h,
    dpadHalf,
    dpadHalf,
    safeInsets,
  );

  const syncDpadAxes = () => {
    let up = false;
    let down = false;
    let left = false;
    let right = false;
    for (const dir of dpadPointersRef.current.values()) {
      if (dir === 'up') up = true;
      else if (dir === 'down') down = true;
      else if (dir === 'left') left = true;
      else if (dir === 'right') right = true;
    }
    setActiveDpadDirs({ up, down, left, right });
    movementAxesRef.current = {
      forward: (up ? 1 : 0) - (down ? 1 : 0),
      turn: (left ? 1 : 0) - (right ? 1 : 0),
    };
    emitTouchState();
  };

  const handleDpadDown = (dir: DpadDir) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dpadPointersRef.current.set(e.pointerId, dir);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    syncDpadAxes();
  };

  const handleDpadEnd = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!dpadPointersRef.current.has(e.pointerId)) return;
    e.preventDefault();
    e.stopPropagation();
    dpadPointersRef.current.delete(e.pointerId);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    syncDpadAxes();
  };

  // ---------- Customizable Action Buttons ----------
  const syncHoldButtons = () => {
    let sprintHeld = false;
    let treadHeld = false;
    const heldMap: Partial<Record<ControlButtonId, boolean>> = {};
    for (const id of buttonPointersRef.current.values()) {
      heldMap[id] = true;
      if (id === 'sprint') sprintHeld = true;
      if (id === 'tread') treadHeld = true;
    }
    holdFlagsRef.current = { sprint: sprintHeld, tread: treadHeld };
    setHeldButtons(heldMap);
    emitTouchState();
  };

  const handleActionDown = (id: ControlButtonId) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    buttonPointersRef.current.set(e.pointerId, id);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    syncHoldButtons();

    if (id === 'shoot') {
      onStartChargeShot();
    } else if (id === 'pass') {
      onPassBall();
    } else if (id === 'steal') {
      onStealBall();
    } else if (id === 'switchPlayer') {
      onSwitchPlayer();
    } else if (id === 'pickup') {
      onPickupBall();
    } else if (id === 'drop') {
      onDropBall();
    }
  };

  const handleActionUp = (id: ControlButtonId, isCancel = false) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (!buttonPointersRef.current.has(e.pointerId)) return;
    e.preventDefault();
    e.stopPropagation();
    buttonPointersRef.current.delete(e.pointerId);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    syncHoldButtons();

    if (id === 'shoot') {
      if (isCancel) onCancelChargeShot();
      else onReleaseChargeShot();
    }
  };

  const isHolding = ballStatus.mode === 'holding' || ballStatus.mode === 'charging';
  const isCharging = ballStatus.mode === 'charging';
  const isStealActive =
    ballStatus.stealState === 'STEAL_APPROACH' ||
    ballStatus.stealState === 'STEAL_JUMP' ||
    ballStatus.stealState === 'STEAL_ARM_EXTENSION' ||
    ballStatus.stealState === 'STEAL_CONTACT';

  const getButtonAppearance = (id: ControlButtonId) => {
    const held = Boolean(heldButtons[id]);
    switch (id) {
      case 'shoot': {
        const active = isCharging || held;
        const available = isHolding;
        return {
          icon: <Target className="w-4 h-4 shrink-0" />,
          text: isCharging ? `${Math.round(ballStatus.shotCharge * 100)}%` : 'SHOOT',
          className: active
            ? 'bg-amber-400 border-amber-200 text-[#05121d] shadow-lg'
            : available
              ? 'bg-[#0b1f33]/92 border-amber-400/75 text-amber-200'
              : 'bg-[#08131f]/80 border-slate-600/40 text-slate-400 opacity-65',
        };
      }
      case 'pass':
        return {
          icon: <Send className="w-4 h-4 shrink-0" />,
          text: 'PASS',
          className: held
            ? 'bg-[#0ea5e9] border-sky-200 text-[#05121d]'
            : isHolding
              ? 'bg-[#0b1f33]/92 border-sky-400/75 text-sky-200'
              : 'bg-[#08131f]/80 border-slate-600/40 text-slate-400 opacity-65',
        };
      case 'sprint':
        return {
          icon: <Zap className="w-4 h-4 shrink-0" />,
          text: 'SPRINT',
          className: held
            ? 'bg-emerald-400 border-emerald-200 text-[#05121d] shadow-lg'
            : 'bg-[#0b1f33]/90 border-emerald-400/55 text-emerald-200',
        };
      case 'steal':
        return {
          icon: <ShieldAlert className="w-4 h-4 shrink-0" />,
          text: isStealActive ? 'STEAL!' : 'STEAL',
          className:
            isStealActive || held
              ? 'bg-amber-400 border-amber-200 text-[#05121d]'
              : ballStatus.canSteal
                ? 'bg-[#0b1f33]/92 border-amber-400/75 text-amber-200'
                : ballStatus.possession === 'away'
                  ? 'bg-[#08131f]/86 border-slate-500/45 text-slate-200 opacity-80'
                  : 'bg-[#08131f]/76 border-slate-600/35 text-slate-400 opacity-60',
        };
      case 'switchPlayer':
        return {
          icon: <RefreshCw className="w-3.5 h-3.5 shrink-0" />,
          text: 'SWITCH',
          className: held
            ? 'bg-[#0ea5e9] border-sky-200 text-[#05121d]'
            : 'bg-[#0b1f33]/90 border-sky-400/50 text-sky-100',
        };
      case 'pickup':
        return {
          icon: <Hand className="w-4 h-4 shrink-0" />,
          text: 'PICKUP',
          className: held
            ? 'bg-emerald-400 border-emerald-200 text-[#05121d]'
            : ballStatus.canPickup && ballStatus.mode === 'loose'
              ? 'bg-[#0b1f33]/92 border-emerald-400/80 text-emerald-200'
              : 'bg-[#08131f]/76 border-slate-600/35 text-slate-400 opacity-55',
        };
      case 'tread':
        return {
          icon: <Waves className="w-4 h-4 shrink-0" />,
          text: 'TREAD',
          className: held
            ? 'bg-[#0ea5e9] border-sky-200 text-[#05121d]'
            : 'bg-[#08131f]/88 border-slate-500/45 text-slate-200',
        };
      case 'drop':
        return {
          icon: <ArrowDown className="w-3.5 h-3.5 shrink-0" />,
          text: 'DROP',
          className: held
            ? 'bg-slate-200 border-white text-[#05121d]'
            : isHolding
              ? 'bg-[#08131f]/90 border-slate-400/60 text-slate-100'
              : 'bg-[#08131f]/72 border-slate-600/30 text-slate-400 opacity-50',
        };
    }
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none" aria-label="Mobile touch controls">
      {/* Hidden safe-area measurement probe reading resolved CSS env() pixel values */}
      <div
        ref={safeProbeRef}
        aria-hidden="true"
        className="fixed top-0 left-0 w-0 h-0 opacity-0 pointer-events-none"
        style={{
          paddingTop: 'var(--safe-top)',
          paddingRight: 'var(--safe-right)',
          paddingBottom: 'var(--safe-bottom)',
          paddingLeft: 'var(--safe-left)',
        }}
      />

      {/* Movement Control: 360° Analog Virtual Joystick (hybrid & joystick modes) */}
      {(controls.mode === 'hybrid' || controls.mode === 'joystick') && (
        <div
          ref={joystickBaseRef}
          onPointerDown={handleJoystickDown}
          onPointerMove={handleJoystickMove}
          onPointerUp={handleJoystickEnd}
          onPointerCancel={handleJoystickEnd}
          role="application"
          aria-label="Virtual swimming joystick"
          className="fixed pointer-events-auto touch-none rounded-full bg-[#08131f]/82 border-2 border-slate-400/45 shadow-xl flex items-center justify-center cursor-pointer"
          style={{
            width: `${joystickDiameter}px`,
            height: `${joystickDiameter}px`,
            left: `${joystickCenter.left}px`,
            top: `${joystickCenter.top}px`,
            transform: 'translate(-50%, -50%)',
            opacity: controls.joystick.opacity,
          }}
        >
          {/* Dead-zone ring */}
          <div
            aria-hidden="true"
            className="rounded-full border border-sky-400/30 pointer-events-none"
            style={{
              width: `${Math.max(18, Math.round(joystickDiameter * controls.joystick.deadZone * 1.6))}px`,
              height: `${Math.max(18, Math.round(joystickDiameter * controls.joystick.deadZone * 1.6))}px`,
            }}
          />
          {/* Axis crosshairs */}
          <span aria-hidden="true" className="absolute inset-x-3 h-px bg-slate-500/25 pointer-events-none" />
          <span aria-hidden="true" className="absolute inset-y-3 w-px bg-slate-500/25 pointer-events-none" />

          {/* Analog thumb knob */}
          <div
            aria-hidden="true"
            className={`absolute rounded-full border-2 pointer-events-none transition-colors ${
              stickVisual.active
                ? 'bg-[#0ea5e9] border-white shadow-lg'
                : 'bg-slate-700/95 border-sky-300/70'
            }`}
            style={{
              width: `${Math.max(36, Math.round(joystickDiameter * 0.4))}px`,
              height: `${Math.max(36, Math.round(joystickDiameter * 0.4))}px`,
              transform: `translate(${stickVisual.x}px, ${stickVisual.y}px)`,
            }}
          />
        </div>
      )}

      {/* Movement Control: 4-Way Simultaneous Direction Buttons (buttons mode) */}
      {controls.mode === 'buttons' && (
        <div
          role="group"
          aria-label="Direction buttons"
          className="fixed pointer-events-none grid grid-cols-3"
          style={{
            left: `${dpadCenter.left}px`,
            top: `${dpadCenter.top}px`,
            transform: 'translate(-50%, -50%)',
            gap: `${dpadGap}px`,
            opacity: controls.dpad.opacity,
          }}
        >
          <div />
          <button
            type="button"
            aria-label="Swim forward"
            onPointerDown={handleDpadDown('up')}
            onPointerUp={handleDpadEnd}
            onPointerCancel={handleDpadEnd}
            className={`pointer-events-auto touch-none flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
              activeDpadDirs.up
                ? 'bg-[#0ea5e9] border-white text-[#04101a]'
                : 'bg-[#08131f]/88 border-slate-500/45 text-slate-100'
            }`}
            style={{ width: `${dpadBtnSize}px`, height: `${dpadBtnSize}px` }}
          >
            <ArrowUp className="w-5 h-5" />
          </button>
          <div />

          <button
            type="button"
            aria-label="Turn left"
            onPointerDown={handleDpadDown('left')}
            onPointerUp={handleDpadEnd}
            onPointerCancel={handleDpadEnd}
            className={`pointer-events-auto touch-none flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
              activeDpadDirs.left
                ? 'bg-[#0ea5e9] border-white text-[#04101a]'
                : 'bg-[#08131f]/88 border-slate-500/45 text-slate-100'
            }`}
            style={{ width: `${dpadBtnSize}px`, height: `${dpadBtnSize}px` }}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            aria-label="Swim backward"
            onPointerDown={handleDpadDown('down')}
            onPointerUp={handleDpadEnd}
            onPointerCancel={handleDpadEnd}
            className={`pointer-events-auto touch-none flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
              activeDpadDirs.down
                ? 'bg-[#0ea5e9] border-white text-[#04101a]'
                : 'bg-[#08131f]/88 border-slate-500/45 text-slate-100'
            }`}
            style={{ width: `${dpadBtnSize}px`, height: `${dpadBtnSize}px` }}
          >
            <ArrowDown className="w-5 h-5" />
          </button>
          <button
            type="button"
            aria-label="Turn right"
            onPointerDown={handleDpadDown('right')}
            onPointerUp={handleDpadEnd}
            onPointerCancel={handleDpadEnd}
            className={`pointer-events-auto touch-none flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
              activeDpadDirs.right
                ? 'bg-[#0ea5e9] border-white text-[#04101a]'
                : 'bg-[#08131f]/88 border-slate-500/45 text-slate-100'
            }`}
            style={{ width: `${dpadBtnSize}px`, height: `${dpadBtnSize}px` }}
          >
            <ArrowRight className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Customizable Action Buttons (independent coordinates, scale, opacity, >=44px hit area) */}
      {CONTROL_BUTTON_IDS.map((id) => {
        const cfg = controls.buttons[id];
        if (!cfg.enabled) return null;

        const baseSize = id === 'shoot' ? 60 : 52;
        const btnPx = Math.max(44, Math.round(baseSize * cfg.size * compactScale));
        const pos = resolveClampedControlPixels(
          cfg.x,
          cfg.y,
          viewport.w,
          viewport.h,
          btnPx / 2,
          btnPx / 2,
          safeInsets,
        );
        const appearance = getButtonAppearance(id);

        return (
          <button
            key={id}
            type="button"
            aria-label={CONTROL_BUTTON_META[id].label}
            onPointerDown={handleActionDown(id)}
            onPointerUp={handleActionUp(id, false)}
            onPointerCancel={handleActionUp(id, true)}
            className={`fixed pointer-events-auto touch-none flex flex-col items-center justify-center gap-0.5 rounded-xl border font-bold tracking-wider transition-colors cursor-pointer shadow-lg ${appearance.className}`}
            style={{
              width: `${btnPx}px`,
              height: `${btnPx}px`,
              left: `${pos.left}px`,
              top: `${pos.top}px`,
              transform: 'translate(-50%, -50%)',
              opacity: cfg.opacity,
            }}
          >
            {appearance.icon}
            <span className="text-[9px] leading-none tracking-[0.06em]">{appearance.text}</span>
          </button>
        );
      })}
    </div>
  );
}
