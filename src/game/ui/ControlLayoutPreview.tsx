import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Move, RotateCcw, Smartphone, Tablet } from 'lucide-react';
import {
  CONTROL_BUTTON_IDS,
  CONTROL_BUTTON_META,
  clampControlPercent,
  createDefaultControlLayout,
  type ControlButtonId,
  type ControlLayoutSettings,
} from '../config/SettingsConfig';

interface ControlLayoutPreviewProps {
  controls: ControlLayoutSettings;
  onChange: (next: ControlLayoutSettings) => void;
}

type SelectedElement = 'movement' | ControlButtonId;

export function ControlLayoutPreview({ controls, onChange }: ControlLayoutPreviewProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragPointerIdRef = useRef<number | null>(null);
  const dragTargetRef = useRef<SelectedElement | null>(null);

  const [previewOrientation, setPreviewOrientation] = useState<'landscape' | 'portrait'>('landscape');
  const [selected, setSelected] = useState<SelectedElement>('shoot');

  const isMovementSelected = selected === 'movement';
  const activeMovementKey = controls.mode === 'buttons' ? 'dpad' : 'joystick';

  const updateButtonPos = (target: SelectedElement, clientX: number, clientY: number) => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const rawX = ((clientX - rect.left) / rect.width) * 100;
    const rawY = ((clientY - rect.top) / rect.height) * 100;
    const clamped = clampControlPercent(rawX, rawY);

    if (target === 'movement') {
      if (controls.mode === 'buttons') {
        onChange({
          ...controls,
          dpad: { ...controls.dpad, x: clamped.x, y: clamped.y },
        });
      } else {
        onChange({
          ...controls,
          joystick: { ...controls.joystick, x: clamped.x, y: clamped.y },
        });
      }
    } else {
      onChange({
        ...controls,
        buttons: {
          ...controls.buttons,
          [target]: { ...controls.buttons[target], x: clamped.x, y: clamped.y },
        },
      });
    }
  };

  const handleElementPointerDown =
    (target: SelectedElement) => (e: ReactPointerEvent<HTMLButtonElement | HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setSelected(target);
      dragPointerIdRef.current = e.pointerId;
      dragTargetRef.current = target;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture errors
      }
      updateButtonPos(target, e.clientX, e.clientY);
    };

  const handleElementPointerMove = (e: ReactPointerEvent<HTMLButtonElement | HTMLDivElement>) => {
    if (dragPointerIdRef.current !== e.pointerId || !dragTargetRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    updateButtonPos(dragTargetRef.current, e.clientX, e.clientY);
  };

  const handleElementPointerUp = (e: ReactPointerEvent<HTMLButtonElement | HTMLDivElement>) => {
    if (dragPointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    dragPointerIdRef.current = null;
    dragTargetRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  const movementPos = controls.mode === 'buttons' ? controls.dpad : controls.joystick;
  const selectedBtnCfg = !isMovementSelected ? controls.buttons[selected] : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
          <Move className="w-3.5 h-3.5 text-sky-400" />
          <span>Drag controls to reposition</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPreviewOrientation('landscape')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer transition-colors ${
              previewOrientation === 'landscape'
                ? 'bg-[#0ea5e9] border-sky-300 text-[#05121d]'
                : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
            }`}
          >
            <Tablet className="w-3 h-3" />
            <span>Landscape</span>
          </button>
          <button
            type="button"
            onClick={() => setPreviewOrientation('portrait')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer transition-colors ${
              previewOrientation === 'portrait'
                ? 'bg-[#0ea5e9] border-sky-300 text-[#05121d]'
                : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
            }`}
          >
            <Smartphone className="w-3 h-3" />
            <span>Portrait</span>
          </button>
        </div>
      </div>

      {/* Interactive Mini-Arena Layout Stage */}
      <div className="flex justify-center">
        <div
          ref={stageRef}
          className={`relative rounded-xl border border-slate-600/60 overflow-hidden select-none touch-none shadow-inner ${
            previewOrientation === 'landscape'
              ? 'w-full aspect-[16/9]'
              : 'w-[min(240px,100%)] aspect-[9/14]'
          }`}
          style={{
            background:
              'radial-gradient(circle at 50% 45%, rgba(14, 165, 233, 0.22), rgba(7, 21, 36, 0.96) 72%)',
          }}
        >
          {/* Pool Lane Guide Grid */}
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none opacity-25"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(148,163,184,0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.28) 1px, transparent 1px)',
              backgroundSize: '20% 20%',
            }}
          />

          {/* Top Scoreboard Safe Zone Indicator */}
          <div
            aria-hidden="true"
            className="absolute top-0 inset-x-0 h-[14%] bg-slate-950/60 border-b border-dashed border-slate-500/40 flex items-center justify-center pointer-events-none"
          >
            <span className="text-[9px] font-bold tracking-[0.14em] text-slate-400">
              SCOREBOARD SAFE ZONE
            </span>
          </div>

          {/* Draggable Movement Control Preview */}
          <div
            role="button"
            tabIndex={0}
            aria-label={controls.mode === 'buttons' ? 'Reposition direction pad' : 'Reposition virtual joystick'}
            onPointerDown={handleElementPointerDown('movement')}
            onPointerMove={handleElementPointerMove}
            onPointerUp={handleElementPointerUp}
            onPointerCancel={handleElementPointerUp}
            onClick={() => setSelected('movement')}
            className={`absolute flex items-center justify-center cursor-grab active:cursor-grabbing touch-none transition-shadow ${
              controls.mode === 'buttons' ? 'rounded-lg' : 'rounded-full'
            } ${
              isMovementSelected
                ? 'border-2 border-amber-300 bg-[#0ea5e9]/30 ring-2 ring-amber-400/35'
                : 'border border-sky-300/70 bg-slate-900/75'
            }`}
            style={{
              width: `${Math.round((previewOrientation === 'portrait' ? 54 : 58) * movementPos.size)}px`,
              height: `${Math.round((previewOrientation === 'portrait' ? 54 : 58) * movementPos.size)}px`,
              left: `${movementPos.x}%`,
              top: `${movementPos.y}%`,
              transform: 'translate(-50%, -50%)',
              opacity: movementPos.opacity,
            }}
          >
            <span className="text-[9px] font-extrabold tracking-wider text-white">
              {controls.mode === 'buttons' ? 'D-PAD' : 'STICK'}
            </span>
          </div>

          {/* Draggable Action Buttons Preview */}
          {CONTROL_BUTTON_IDS.map((id) => {
            const cfg = controls.buttons[id];
            if (!cfg.enabled) return null;
            const isSel = selected === id;
            const basePx = previewOrientation === 'portrait' ? 30 : 34;
            const sizePx = Math.round(basePx * cfg.size);

            return (
              <button
                key={id}
                type="button"
                aria-label={`Reposition ${CONTROL_BUTTON_META[id].label}`}
                onPointerDown={handleElementPointerDown(id)}
                onPointerMove={handleElementPointerMove}
                onPointerUp={handleElementPointerUp}
                onPointerCancel={handleElementPointerUp}
                className={`absolute flex items-center justify-center rounded-lg font-bold text-[8px] tracking-tight cursor-grab active:cursor-grabbing touch-none ${
                  isSel
                    ? 'bg-amber-400 border-2 border-white text-[#05121d] ring-2 ring-amber-300/40 z-10'
                    : 'bg-[#0b1f33]/92 border border-sky-400/65 text-sky-100'
                }`}
                style={{
                  width: `${sizePx}px`,
                  height: `${sizePx}px`,
                  left: `${cfg.x}%`,
                  top: `${cfg.y}%`,
                  transform: 'translate(-50%, -50%)',
                  opacity: cfg.opacity,
                }}
              >
                {CONTROL_BUTTON_META[id].shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Action Button Enable/Select Quick Strip */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
          Select Element &amp; Enable Buttons
        </span>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelected('movement')}
            className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer transition-colors ${
              isMovementSelected
                ? 'bg-amber-400 border-amber-300 text-[#05121d]'
                : 'bg-slate-900 border-slate-700 text-slate-200 hover:border-slate-500'
            }`}
          >
            {controls.mode === 'buttons' ? 'D-Pad' : 'Joystick'}
          </button>
          {CONTROL_BUTTON_IDS.map((id) => {
            const cfg = controls.buttons[id];
            const isSel = selected === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSelected(id)}
                className={`px-2.5 py-1 rounded text-[11px] font-semibold border cursor-pointer transition-colors ${
                  isSel
                    ? 'bg-amber-400 border-amber-300 text-[#05121d]'
                    : cfg.enabled
                      ? 'bg-slate-900 border-sky-500/45 text-sky-100 hover:border-sky-400'
                      : 'bg-slate-950 border-slate-800 text-slate-500 line-through'
                }`}
              >
                {CONTROL_BUTTON_META[id].label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Element Properties Inspector */}
      <div className="p-3 rounded-lg bg-[#06101a] border border-slate-700/70 flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold tracking-wide text-amber-300 uppercase">
            {isMovementSelected
              ? controls.mode === 'buttons'
                ? '4-Way D-Pad Properties'
                : 'Virtual Joystick Properties'
              : `${CONTROL_BUTTON_META[selected].label} Button`}
          </span>
          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
            X {movementPos && isMovementSelected ? movementPos.x : selectedBtnCfg?.x}% · Y{' '}
            {isMovementSelected ? movementPos.y : selectedBtnCfg?.y}%
          </span>
        </div>

        {!isMovementSelected && selectedBtnCfg && (
          <label className="flex items-center justify-between cursor-pointer py-0.5">
            <span className="text-xs text-slate-200 font-medium">
              Show {CONTROL_BUTTON_META[selected].label} On Screen
            </span>
            <input
              type="checkbox"
              checked={selectedBtnCfg.enabled}
              onChange={(e) =>
                onChange({
                  ...controls,
                  buttons: {
                    ...controls.buttons,
                    [selected]: { ...selectedBtnCfg, enabled: e.target.checked },
                  },
                })
              }
              className="w-4 h-4 accent-[#0ea5e9] cursor-pointer"
            />
          </label>
        )}

        {/* Size Scale */}
        <label className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300">Size Scale</span>
            <span className="font-mono text-sky-300 tabular-nums">
              {Math.round((isMovementSelected ? controls[activeMovementKey].size : selectedBtnCfg!.size) * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0.75}
            max={1.45}
            step={0.05}
            value={isMovementSelected ? controls[activeMovementKey].size : selectedBtnCfg!.size}
            onChange={(e) => {
              const size = Number(e.target.value);
              if (isMovementSelected) {
                if (activeMovementKey === 'joystick') {
                  onChange({ ...controls, joystick: { ...controls.joystick, size } });
                } else {
                  onChange({ ...controls, dpad: { ...controls.dpad, size } });
                }
              } else {
                onChange({
                  ...controls,
                  buttons: {
                    ...controls.buttons,
                    [selected]: { ...selectedBtnCfg!, size },
                  },
                });
              }
            }}
            className="bb-slider"
          />
        </label>

        {/* Opacity */}
        <label className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300">Opacity</span>
            <span className="font-mono text-sky-300 tabular-nums">
              {Math.round((isMovementSelected ? controls[activeMovementKey].opacity : selectedBtnCfg!.opacity) * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0.35}
            max={1.0}
            step={0.05}
            value={isMovementSelected ? controls[activeMovementKey].opacity : selectedBtnCfg!.opacity}
            onChange={(e) => {
              const opacity = Number(e.target.value);
              if (isMovementSelected) {
                if (activeMovementKey === 'joystick') {
                  onChange({ ...controls, joystick: { ...controls.joystick, opacity } });
                } else {
                  onChange({ ...controls, dpad: { ...controls.dpad, opacity } });
                }
              } else {
                onChange({
                  ...controls,
                  buttons: {
                    ...controls.buttons,
                    [selected]: { ...selectedBtnCfg!, opacity },
                  },
                });
              }
            }}
            className="bb-slider"
          />
        </label>

        {/* Joystick Sensitivity & Dead Zone OR D-Pad Spacing */}
        {isMovementSelected && controls.mode !== 'buttons' && (
          <>
            <label className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">Joystick Sensitivity</span>
                <span className="font-mono text-sky-300 tabular-nums">
                  {controls.joystick.sensitivity.toFixed(2)}×
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.05}
                value={controls.joystick.sensitivity}
                onChange={(e) =>
                  onChange({
                    ...controls,
                    joystick: { ...controls.joystick, sensitivity: Number(e.target.value) },
                  })
                }
                className="bb-slider"
              />
            </label>
            <label className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">Joystick Dead Zone</span>
                <span className="font-mono text-sky-300 tabular-nums">
                  {Math.round(controls.joystick.deadZone * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.04}
                max={0.35}
                step={0.02}
                value={controls.joystick.deadZone}
                onChange={(e) =>
                  onChange({
                    ...controls,
                    joystick: { ...controls.joystick, deadZone: Number(e.target.value) },
                  })
                }
                className="bb-slider"
              />
            </label>
          </>
        )}

        {isMovementSelected && controls.mode === 'buttons' && (
          <label className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">Direction Button Spacing</span>
              <span className="font-mono text-sky-300 tabular-nums">
                {Math.round(controls.dpad.spacing)}px
              </span>
            </div>
            <input
              type="range"
              min={2}
              max={14}
              step={1}
              value={controls.dpad.spacing}
              onChange={(e) =>
                onChange({
                  ...controls,
                  dpad: { ...controls.dpad, spacing: Number(e.target.value) },
                })
              }
              className="bb-slider"
            />
          </label>
        )}

        <div className="pt-1 flex justify-end">
          <button
            type="button"
            onClick={() => {
              const def = createDefaultControlLayout();
              onChange({
                ...def,
                mode: controls.mode,
                touchVisibility: controls.touchVisibility,
              });
            }}
            className="flex items-center gap-1.5 text-xs font-semibold text-sky-300 hover:text-sky-200 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restore Default Layout</span>
          </button>
        </div>
      </div>
    </div>
  );
}
