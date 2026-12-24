import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Flame,
  Hand,
  RefreshCw,
  Sword,
  Wind,
} from 'lucide-react';
import type { GameEngine } from '../game/engine';
import type { HudSnapshot } from '../game/types';

interface MobileControlsProps {
  engineRef: React.RefObject<GameEngine | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  hud: HudSnapshot;
  visible: boolean;
}

interface JoystickVisual {
  active: boolean;
  baseX: number;
  baseY: number;
  knobX: number;
  knobY: number;
  magnitude: number;
}

const JOYSTICK_MAX_RADIUS = 46;

export const MobileControls: React.FC<MobileControlsProps> = ({
  engineRef,
  canvasRef,
  hud,
  visible,
}) => {
  const joyZoneRef = useRef<HTMLDivElement | null>(null);

  // Independent pointer IDs so left joystick + right aim + multiple right buttons never collide
  const joyPointerIdRef = useRef<number | null>(null);
  const joyOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const aimPointerIdRef = useRef<number | null>(null);
  const firePointerIdRef = useRef<number | null>(null);
  const rollPointerIdRef = useRef<number | null>(null);
  const reloadPointerIdRef = useRef<number | null>(null);
  const grenadePointerIdRef = useRef<number | null>(null);
  const interactPointerIdRef = useRef<number | null>(null);

  const [joyVis, setJoyVis] = useState<JoystickVisual>({
    active: false,
    baseX: 84,
    baseY: 84,
    knobX: 0,
    knobY: 0,
    magnitude: 0,
  });

  const [pressed, setPressed] = useState({
    fire: false,
    roll: false,
    reload: false,
    grenade: false,
    interact: false,
  });

  const resetAllPointers = useCallback(() => {
    joyPointerIdRef.current = null;
    aimPointerIdRef.current = null;
    firePointerIdRef.current = null;
    rollPointerIdRef.current = null;
    reloadPointerIdRef.current = null;
    grenadePointerIdRef.current = null;
    interactPointerIdRef.current = null;

    setJoyVis((prev) =>
      prev.active ? { ...prev, active: false, knobX: 0, knobY: 0, magnitude: 0 } : prev
    );
    setPressed({
      fire: false,
      roll: false,
      reload: false,
      grenade: false,
      interact: false,
    });
    engineRef.current?.resetTouchInputs();
  }, [engineRef]);

  // Reset all virtual inputs whenever controls hide or game leaves PLAYING
  useEffect(() => {
    if (!visible || hud.phase !== 'PLAYING') {
      resetAllPointers();
    }
  }, [visible, hud.phase, resetAllPointers]);

  useEffect(() => {
    const onBlurOrHide = () => {
      resetAllPointers();
    };
    const onVisibility = () => {
      if (document.hidden) resetAllPointers();
    };
    window.addEventListener('blur', onBlurOrHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', onBlurOrHide);
      document.removeEventListener('visibilitychange', onVisibility);
      resetAllPointers();
    };
  }, [resetAllPointers]);

  const updateCanvasAimFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      const engine = engineRef.current;
      if (!canvas || !engine) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const sx = ((clientX - rect.left) / rect.width) * engine.viewWidth;
      const sy = ((clientY - rect.top) / rect.height) * engine.viewHeight;
      engine.input.touchActive = true;
      engine.input.mouseScreenX = Math.max(0, Math.min(engine.viewWidth, sx));
      engine.input.mouseScreenY = Math.max(0, Math.min(engine.viewHeight, sy));
      engine.input.mouseX = engine.input.mouseScreenX + engine.cameraX;
      engine.input.mouseY = engine.input.mouseScreenY + engine.cameraY;
    },
    [canvasRef, engineRef]
  );

  // ======================== LEFT DYNAMIC VIRTUAL JOYSTICK ========================
  const releaseJoystick = useCallback(
    (pointerId?: number) => {
      if (pointerId !== undefined && joyPointerIdRef.current !== pointerId) return;
      joyPointerIdRef.current = null;
      const engine = engineRef.current;
      if (engine) {
        engine.input.joyX = 0;
        engine.input.joyY = 0;
        engine.input.joyMagnitude = 0;
      }
      setJoyVis((prev) => ({
        ...prev,
        active: false,
        knobX: 0,
        knobY: 0,
        magnitude: 0,
      }));
    },
    [engineRef]
  );

  const handleJoyPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch') return;
    if (joyPointerIdRef.current !== null) return;
    e.preventDefault();
    e.stopPropagation();

    const engine = engineRef.current;
    if (engine) {
      engine.unlockAudio();
      engine.input.touchActive = true;
    }

    const zone = joyZoneRef.current;
    if (!zone) return;
    const rect = zone.getBoundingClientRect();
    const localX = Math.max(54, Math.min(rect.width - 54, e.clientX - rect.left));
    const localY = Math.max(54, Math.min(rect.height - 54, e.clientY - rect.top));

    joyPointerIdRef.current = e.pointerId;
    joyOriginRef.current = { x: e.clientX, y: e.clientY };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic or unsupported pointer capture errors
    }

    setJoyVis({
      active: true,
      baseX: localX,
      baseY: localY,
      knobX: 0,
      knobY: 0,
      magnitude: 0,
    });
  };

  const handleJoyPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch') return;
    if (joyPointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();

    const dx = e.clientX - joyOriginRef.current.x;
    const dy = e.clientY - joyOriginRef.current.y;
    const rawDist = Math.hypot(dx, dy);
    const clampedDist = Math.min(rawDist, JOYSTICK_MAX_RADIUS);
    const angle = rawDist > 0.001 ? Math.atan2(dy, dx) : 0;
    const knobX = Math.cos(angle) * clampedDist;
    const knobY = Math.sin(angle) * clampedDist;
    const magnitude = Math.min(1, rawDist / JOYSTICK_MAX_RADIUS);

    const engine = engineRef.current;
    if (engine) {
      engine.input.touchActive = true;
      engine.input.joyX = knobX / JOYSTICK_MAX_RADIUS;
      engine.input.joyY = knobY / JOYSTICK_MAX_RADIUS;
      engine.input.joyMagnitude = magnitude;
    }

    setJoyVis((prev) => ({
      ...prev,
      knobX,
      knobY,
      magnitude,
    }));
  };

  const handleJoyPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch') return;
    if (joyPointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    releaseJoystick(e.pointerId);
  };

  // ======================== RIGHT-HALF MANUAL AIM DRAG ZONE ========================
  const releaseAimDrag = useCallback(
    (pointerId?: number) => {
      if (pointerId !== undefined && aimPointerIdRef.current !== pointerId) return;
      aimPointerIdRef.current = null;
      const engine = engineRef.current;
      if (engine) {
        engine.input.touchManualAimActive = false;
        engine.input.touchManualAimTimer = 1.8;
      }
    },
    [engineRef]
  );

  const handleAimZoneDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch') return;
    if (aimPointerIdRef.current !== null) return;
    e.preventDefault();
    const engine = engineRef.current;
    if (engine) {
      engine.unlockAudio();
      engine.input.touchActive = true;
      engine.input.touchManualAimActive = true;
      engine.input.touchManualAimTimer = 1.8;
    }
    aimPointerIdRef.current = e.pointerId;
    updateCanvasAimFromClient(e.clientX, e.clientY);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handleAimZoneMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch') return;
    if (aimPointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    updateCanvasAimFromClient(e.clientX, e.clientY);
  };

  const handleAimZoneUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch') return;
    if (aimPointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    releaseAimDrag(e.pointerId);
  };

  // ======================== RIGHT-HAND ACTION BUTTON HANDLERS ========================
  const releaseFire = useCallback(
    (pointerId?: number) => {
      if (pointerId !== undefined && firePointerIdRef.current !== pointerId) return;
      firePointerIdRef.current = null;
      if (engineRef.current) {
        engineRef.current.input.mouseDown = false;
      }
      setPressed((p) => (p.fire ? { ...p, fire: false } : p));
    },
    [engineRef]
  );

  const handleFireDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== 'touch') return;
    e.preventDefault();
    e.stopPropagation();
    const engine = engineRef.current;
    if (engine) {
      engine.unlockAudio();
      engine.input.touchActive = true;
      engine.input.mouseDown = true;
    }
    firePointerIdRef.current = e.pointerId;
    setPressed((p) => ({ ...p, fire: true }));
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handleFireUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== 'touch') return;
    if (firePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    releaseFire(e.pointerId);
  };

  const handleRollDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== 'touch') return;
    e.preventDefault();
    e.stopPropagation();
    const engine = engineRef.current;
    if (engine) {
      engine.unlockAudio();
      engine.input.touchActive = true;
      engine.input.shiftJustPressed = true;
    }
    rollPointerIdRef.current = e.pointerId;
    setPressed((p) => ({ ...p, roll: true }));
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handleRollUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== 'touch') return;
    if (rollPointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    rollPointerIdRef.current = null;
    setPressed((p) => ({ ...p, roll: false }));
  };

  const handleReloadDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== 'touch') return;
    e.preventDefault();
    e.stopPropagation();
    const engine = engineRef.current;
    if (engine) {
      engine.unlockAudio();
      engine.input.touchActive = true;
      engine.input.reloadJustPressed = true;
    }
    reloadPointerIdRef.current = e.pointerId;
    setPressed((p) => ({ ...p, reload: true }));
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handleReloadUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== 'touch') return;
    if (reloadPointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    reloadPointerIdRef.current = null;
    setPressed((p) => ({ ...p, reload: false }));
  };

  const handleGrenadeDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== 'touch') return;
    e.preventDefault();
    e.stopPropagation();
    const engine = engineRef.current;
    if (engine) {
      engine.unlockAudio();
      engine.input.touchActive = true;
      engine.input.grenadeJustPressed = true;
    }
    grenadePointerIdRef.current = e.pointerId;
    setPressed((p) => ({ ...p, grenade: true }));
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handleGrenadeUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== 'touch') return;
    if (grenadePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    grenadePointerIdRef.current = null;
    setPressed((p) => ({ ...p, grenade: false }));
  };

  const releaseInteract = useCallback(
    (pointerId?: number) => {
      if (pointerId !== undefined && interactPointerIdRef.current !== pointerId) return;
      interactPointerIdRef.current = null;
      if (engineRef.current) {
        engineRef.current.input.eHeld = false;
      }
      setPressed((p) => (p.interact ? { ...p, interact: false } : p));
    },
    [engineRef]
  );

  const handleInteractDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== 'touch') return;
    e.preventDefault();
    e.stopPropagation();
    const engine = engineRef.current;
    if (engine) {
      engine.unlockAudio();
      engine.input.touchActive = true;
      if (!engine.input.eHeld) {
        engine.input.eJustPressed = true;
      }
      engine.input.eHeld = true;
    }
    interactPointerIdRef.current = e.pointerId;
    setPressed((p) => ({ ...p, interact: true }));
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handleInteractUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== 'touch') return;
    if (interactPointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    releaseInteract(e.pointerId);
  };

  if (!visible || hud.phase !== 'PLAYING') {
    return null;
  }

  const isSprintMax = joyVis.active && joyVis.magnitude >= 0.9;
  const rollOnCooldown = hud.rollCooldownLeft > 0.02;
  const rollCooldownDeg = Math.round((1 - hud.rollReadyRatio) * 360);
  const reloadEmpty = hud.hasFirearm && !hud.isReloading && hud.magAmmo === 0;
  const reloadLow = hud.hasFirearm && !hud.isReloading && hud.magAmmo > 0 && hud.magAmmo <= 2;
  const noGrenades = hud.grenadesLeft <= 0;
  const hasInteract = Boolean(hud.interactPrompt);
  const interactUrgent = Boolean(hud.interactPrompt?.urgent || hud.allyKneeling);
  const interactLabel = hud.interactPrompt?.label ?? (hud.allyKneeling ? '拉起战友' : '互动');

  const isReconOnly = hud.combatMode === 'recon_only';
  const isBladeMode = hud.combatMode === 'stealth_blade';

  return (
    <div
      className="fixed inset-0 z-30 pointer-events-none select-none overflow-hidden"
      style={{ touchAction: 'none' }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Right-half open touch-drag manual aim surface (sits behind action buttons) */}
      <div
        className="absolute right-0 top-11 bottom-0 w-[52%] pointer-events-auto"
        style={{ touchAction: 'none' }}
        onPointerDown={handleAimZoneDown}
        onPointerMove={handleAimZoneMove}
        onPointerUp={handleAimZoneUp}
        onPointerCancel={handleAimZoneUp}
        onLostPointerCapture={() => releaseAimDrag()}
      />

      {/* ================= LEFT-BOTTOM DYNAMIC VIRTUAL JOYSTICK ZONE ================= */}
      <div
        ref={joyZoneRef}
        className="absolute left-0 bottom-0 w-[40%] h-[58%] pointer-events-auto"
        style={{
          touchAction: 'none',
          paddingLeft: 'env(safe-area-inset-left, 0px)',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        }}
        onPointerDown={handleJoyPointerDown}
        onPointerMove={handleJoyPointerMove}
        onPointerUp={handleJoyPointerUp}
        onPointerCancel={handleJoyPointerUp}
        onLostPointerCapture={() => releaseJoystick()}
      >
        {joyVis.active ? (
          /* Active dynamic joystick anchored where the left thumb touched down */
          <div
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
            style={{
              left: `${joyVis.baseX}px`,
              top: `${joyVis.baseY}px`,
            }}
          >
            {/* Outer Base Ring */}
            <div
              className={`w-[108px] h-[108px] rounded-full border-2 flex items-center justify-center transition-colors duration-100 ${
                isSprintMax
                  ? 'bg-amber-500/18 border-amber-300/85 shadow-[0_0_20px_rgba(251,191,36,0.35)]'
                  : 'bg-slate-900/42 border-slate-300/45'
              }`}
            >
              {/* Subtle cardinal ticks */}
              <span className="absolute top-1.5 w-1 h-1.5 bg-slate-300/45 rounded-full" />
              <span className="absolute bottom-1.5 w-1 h-1.5 bg-slate-300/45 rounded-full" />
              <span className="absolute left-1.5 h-1 w-1.5 bg-slate-300/45 rounded-full" />
              <span className="absolute right-1.5 h-1 w-1.5 bg-slate-300/45 rounded-full" />

              {/* Thumb Knob */}
              <div
                className={`w-[46px] h-[46px] rounded-full border-2 transition-colors duration-75 ${
                  isSprintMax
                    ? 'bg-amber-400/75 border-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.65)]'
                    : 'bg-slate-100/55 border-white/80'
                }`}
                style={{
                  transform: `translate3d(${joyVis.knobX}px, ${joyVis.knobY}px, 0)`,
                }}
              />
            </div>
            {isSprintMax && (
              <div className="mt-1 text-center text-[10px] font-bold tracking-wider text-amber-300 drop-shadow">
                疾行
              </div>
            )}
          </div>
        ) : (
          /* Semi-transparent standby ring pinned tightly to bottom-left safe area */
          <div
            className="pointer-events-none absolute flex items-center justify-center"
            style={{
              left: 'max(10px, env(safe-area-inset-left, 0px))',
              bottom: 'max(10px, env(safe-area-inset-bottom, 0px))',
            }}
          >
            <div className="w-[88px] h-[88px] rounded-full border border-slate-200/25 bg-slate-950/22 flex items-center justify-center">
              <div className="w-[34px] h-[34px] rounded-full border border-slate-200/35 bg-slate-200/18 flex items-center justify-center">
                <span className="text-[10px] font-semibold text-slate-200/65">移动</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ================= RIGHT-BOTTOM ARC ACTION BUTTON CLUSTER (edge-hugging) ================= */}
      <div
        className="pointer-events-none absolute right-0 bottom-0 w-[216px] h-[206px]"
        style={{
          marginRight: 'max(8px, env(safe-area-inset-right, 0px))',
          marginBottom: 'max(8px, env(safe-area-inset-bottom, 0px))',
        }}
      >
        {/* Contextual Button: Interact / Pull Up Ally / Plant Bomb / Takedown / Cut Wire (E) */}
        <button
          type="button"
          aria-label={interactLabel}
          onPointerDown={handleInteractDown}
          onPointerUp={handleInteractUp}
          onPointerCancel={handleInteractUp}
          onLostPointerCapture={() => releaseInteract()}
          className={`pointer-events-auto absolute right-[144px] bottom-[84px] min-w-[56px] h-[56px] px-1.5 rounded-full border-2 flex flex-col items-center justify-center transition-all duration-150 ${
            pressed.interact ? 'scale-90' : 'scale-100'
          } ${
            hasInteract || hud.allyKneeling
              ? interactUrgent
                ? 'opacity-100 bg-emerald-600/82 border-emerald-200 text-white shadow-[0_0_22px_rgba(52,211,153,0.65)] animate-pulse'
                : 'opacity-95 bg-amber-600/78 border-amber-200 text-white shadow-[0_0_16px_rgba(251,191,36,0.45)]'
              : 'opacity-20 bg-slate-900/45 border-slate-400/40 text-slate-200'
          }`}
          style={{ touchAction: 'none' }}
        >
          <Hand className="w-4 h-4 shrink-0" />
          <span className="text-[10px] font-bold leading-tight mt-0.5 whitespace-nowrap">
            {interactLabel}
          </span>
        </button>

        {/* Secondary Button 3 (Far Left of Fire): Grenade (when chapter has grenades) */}
        {hud.maxGrenades > 0 && (
          <button
            type="button"
            aria-label="手榴弹"
            onPointerDown={handleGrenadeDown}
            onPointerUp={handleGrenadeUp}
            onPointerCancel={handleGrenadeUp}
            onLostPointerCapture={() => {
              grenadePointerIdRef.current = null;
              setPressed((p) => ({ ...p, grenade: false }));
            }}
            className={`pointer-events-auto absolute right-[94px] bottom-[6px] w-[52px] h-[52px] rounded-full border-2 flex flex-col items-center justify-center transition-transform duration-75 ${
              pressed.grenade ? 'scale-90' : 'scale-100'
            } ${
              noGrenades
                ? 'bg-slate-900/45 border-slate-600/50 text-slate-500 opacity-55'
                : pressed.grenade
                  ? 'bg-orange-500/85 border-amber-100 text-white shadow-[0_0_16px_rgba(251,146,60,0.75)]'
                  : 'bg-orange-950/65 border-orange-300/75 text-amber-100'
            }`}
            style={{ touchAction: 'none' }}
          >
            <Flame className="w-4 h-4 shrink-0" />
            <span className="text-[10px] font-bold leading-none mt-0.5">手雷</span>
            <span
              className={`absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-mono font-bold flex items-center justify-center border ${
                noGrenades
                  ? 'bg-slate-800 border-slate-600 text-slate-400'
                  : 'bg-amber-400 border-amber-100 text-slate-950'
              }`}
            >
              {hud.grenadesLeft}
            </span>
          </button>
        )}

        {/* Secondary Button 1 (Upper-Left of Fire): Roll / Dodge with 1.5s Cooldown Mask Ring */}
        <button
          type="button"
          aria-label="翻滚闪避"
          onPointerDown={handleRollDown}
          onPointerUp={handleRollUp}
          onPointerCancel={handleRollUp}
          onLostPointerCapture={() => {
            rollPointerIdRef.current = null;
            setPressed((p) => ({ ...p, roll: false }));
          }}
          className={`pointer-events-auto absolute right-[78px] bottom-[68px] w-[52px] h-[52px] rounded-full border-2 overflow-hidden flex flex-col items-center justify-center transition-transform duration-75 ${
            pressed.roll ? 'scale-90' : 'scale-100'
          } ${
            rollOnCooldown
              ? 'bg-slate-900/70 border-slate-500/60 text-slate-300'
              : pressed.roll
                ? 'bg-sky-500/80 border-sky-100 text-white shadow-[0_0_16px_rgba(56,189,248,0.7)]'
                : 'bg-sky-950/65 border-sky-300/75 text-sky-100'
          }`}
          style={{ touchAction: 'none' }}
        >
          {/* 1.5s Radial Cooldown Mask Overlay */}
          {rollOnCooldown && (
            <div
              className="pointer-events-none absolute inset-0 rounded-full"
              style={{
                background: `conic-gradient(rgba(15,23,42,0.78) ${rollCooldownDeg}deg, transparent ${rollCooldownDeg}deg)`,
              }}
            />
          )}
          <div className="relative z-10 flex flex-col items-center justify-center">
            {rollOnCooldown ? (
              <span className="font-mono tabular-nums text-[11px] font-bold text-sky-200">
                {hud.rollCooldownLeft.toFixed(1)}s
              </span>
            ) : (
              <>
                <Wind className="w-4 h-4 shrink-0" />
                <span className="text-[10px] font-bold leading-none mt-0.5">翻滚</span>
              </>
            )}
          </div>
        </button>

        {/* Secondary Button 2 (Directly Above Fire): Reload + Live Magazine Count (firearm chapters) */}
        {hud.hasFirearm && (
          <button
            type="button"
            aria-label="换弹"
            onPointerDown={handleReloadDown}
            onPointerUp={handleReloadUp}
            onPointerCancel={handleReloadUp}
            onLostPointerCapture={() => {
              reloadPointerIdRef.current = null;
              setPressed((p) => ({ ...p, reload: false }));
            }}
            className={`pointer-events-auto absolute right-[8px] bottom-[92px] w-[52px] h-[52px] rounded-full border-2 overflow-hidden flex flex-col items-center justify-center transition-transform duration-75 ${
              pressed.reload ? 'scale-90' : 'scale-100'
            } ${
              hud.isReloading
                ? 'bg-amber-950/75 border-amber-300 text-amber-200'
                : reloadEmpty
                  ? 'bg-red-900/80 border-red-300 text-red-100 shadow-[0_0_16px_rgba(248,113,113,0.75)] animate-pulse'
                  : reloadLow
                    ? 'bg-amber-900/70 border-amber-300/85 text-amber-100'
                    : pressed.reload
                      ? 'bg-slate-600/80 border-white text-white'
                      : 'bg-slate-900/62 border-slate-300/65 text-slate-100'
            }`}
            style={{ touchAction: 'none' }}
          >
            {hud.isReloading && (
              <div
                className="pointer-events-none absolute inset-0 rounded-full"
                style={{
                  background: `conic-gradient(rgba(251,191,36,0.42) ${Math.round(hud.reloadProgress * 360)}deg, transparent ${Math.round(hud.reloadProgress * 360)}deg)`,
                }}
              />
            )}
            <div className="relative z-10 flex flex-col items-center justify-center">
              <RefreshCw
                className={`w-3.5 h-3.5 shrink-0 ${hud.isReloading ? 'animate-spin' : ''}`}
              />
              <span className="font-mono tabular-nums text-[9px] font-bold leading-none mt-0.5">
                {hud.isReloading ? '换弹' : `${hud.magAmmo}/${hud.ammoReserve}`}
              </span>
            </div>
          </button>
        )}

        {/* Primary Large Button (Bottom-Right Anchor): Fire / Attack (Hold for continuous auto-fire) */}
        <button
          type="button"
          aria-label={
            hud.assassinationReady
              ? '暗杀'
              : isBladeMode || isReconOnly
                ? '挥刀攻击'
                : '射击'
          }
          onPointerDown={handleFireDown}
          onPointerUp={handleFireUp}
          onPointerCancel={handleFireUp}
          onLostPointerCapture={() => releaseFire()}
          className={`pointer-events-auto absolute right-[2px] bottom-[4px] w-[74px] h-[74px] rounded-full border-2 flex flex-col items-center justify-center transition-all duration-150 ${
            pressed.fire
              ? 'scale-92'
              : hud.assassinationReady
                ? 'scale-108'
                : 'scale-100'
          } ${
            hud.assassinationReady
              ? pressed.fire
                ? 'bg-red-500/95 border-white text-white shadow-[0_0_30px_rgba(239,68,68,0.98)]'
                : 'bg-red-600/88 border-red-200 text-white shadow-[0_0_24px_rgba(239,68,68,0.9)]'
              : isBladeMode || isReconOnly
                ? pressed.fire
                  ? 'bg-sky-500/85 border-white text-white shadow-[0_0_24px_rgba(56,189,248,0.85)]'
                  : 'bg-sky-900/68 border-sky-300/80 text-sky-50 shadow-lg'
                : pressed.fire
                  ? 'bg-red-500/88 border-amber-100 text-white shadow-[0_0_26px_rgba(239,68,68,0.85)]'
                  : 'bg-red-950/68 border-red-300/80 text-red-50 shadow-lg'
          }`}
          style={{ touchAction: 'none' }}
        >
          {hud.assassinationReady && !pressed.fire && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-[-4px] rounded-full border-2 border-red-400/85 animate-ping"
              style={{ animationDuration: '1.1s' }}
            />
          )}
          {hud.assassinationReady || isBladeMode || isReconOnly ? (
            <Sword
              className={`w-6 h-6 shrink-0 relative z-10 ${
                hud.assassinationReady ? 'animate-pulse' : ''
              }`}
            />
          ) : (
            <Crosshair className="w-7 h-7 shrink-0 relative z-10" />
          )}
          <span className="text-xs font-bold tracking-wider mt-0.5 relative z-10">
            {hud.assassinationReady
              ? '暗杀'
              : isBladeMode || isReconOnly
                ? '挥刀'
                : '射击'}
          </span>
        </button>
      </div>
    </div>
  );
};
