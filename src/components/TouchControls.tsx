import React, { useEffect, useRef, useState } from 'react';

export type TouchButtonKey = 'jump' | 'attack' | 'special' | 'shield' | 'grab';

interface TouchControlsProps {
  onJoystick: (x: number, y: number) => void;
  onButton: (key: TouchButtonKey, pressed: boolean) => void;
  /** Con mando físico en uso se atenúan; tocar la pantalla los recupera. */
  dimmed?: boolean;
}

const DEADZONE = 0.1;

function tapHaptic(): void {
  try {
    navigator.vibrate?.(10);
  } catch {
    // ignore on unsupported browsers
  }
}

export const TouchControls: React.FC<TouchControlsProps> = ({ onJoystick, onButton, dimmed }) => {
  const [visible, setVisible] = useState(false);
  const [padMode, setPadMode] = useState<'stick' | 'dpad'>('stick');
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [dpadDir, setDpadDir] = useState({ x: 0, y: 0 });
  const [joyActive, setJoyActive] = useState(false);
  const [pressedMap, setPressedMap] = useState<Record<string, boolean>>({});
  const joyRef = useRef<HTMLDivElement>(null);
  const dpadRef = useRef<HTMLDivElement>(null);
  const leftPointerId = useRef<number | null>(null);
  const btnPointers = useRef<Record<TouchButtonKey, Set<number>>>({
    jump: new Set(),
    attack: new Set(),
    special: new Set(),
    shield: new Set(),
    grab: new Set(),
  });

  // Latest callbacks, so window-level release handlers never go stale.
  const cbRef = useRef({ onJoystick, onButton });
  cbRef.current = { onJoystick, onButton };

  useEffect(() => {
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    setVisible(isTouch);
  }, []);

  // --- Stuck-control guard -------------------------------------------------
  // Bug: if the pointerup for the stick was ever lost (iOS gesture/call
  // interruption, switching stick<->dpad mid-hold unmounting the element,
  // pointer capture dropped), leftPointerId stayed set forever: the last
  // direction (e.g. left) kept applying and every new touch on the stick
  // was ignored, so the fighter could not move. Fixes: release on any
  // window pointerup/cancel, on blur/hide, on lostpointercapture, when
  // toggling pad mode, and let a fresh touch take over the stick.
  useEffect(() => {
    const releasePointer = (pointerId: number) => {
      if (leftPointerId.current === pointerId) {
        leftPointerId.current = null;
        setJoyActive(false);
        setKnobOffset({ x: 0, y: 0 });
        setDpadDir({ x: 0, y: 0 });
        cbRef.current.onJoystick(0, 0);
      }
      (Object.keys(btnPointers.current) as TouchButtonKey[]).forEach((key) => {
        if (btnPointers.current[key].delete(pointerId)) {
          const isDown = btnPointers.current[key].size > 0;
          setPressedMap((prev) => ({ ...prev, [key]: isDown }));
          cbRef.current.onButton(key, isDown);
        }
      });
    };
    const resetAll = () => {
      leftPointerId.current = null;
      setJoyActive(false);
      setKnobOffset({ x: 0, y: 0 });
      setDpadDir({ x: 0, y: 0 });
      cbRef.current.onJoystick(0, 0);
      (Object.keys(btnPointers.current) as TouchButtonKey[]).forEach((key) => {
        if (btnPointers.current[key].size > 0) {
          btnPointers.current[key].clear();
          cbRef.current.onButton(key, false);
        }
      });
      setPressedMap({});
    };
    const onUp = (e: PointerEvent) => releasePointer(e.pointerId);
    const onVis = () => {
      if (document.hidden) resetAll();
    };
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
    window.addEventListener('blur', resetAll);
    window.addEventListener('pagehide', resetAll);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onUp, true);
      window.removeEventListener('blur', resetAll);
      window.removeEventListener('pagehide', resetAll);
      document.removeEventListener('visibilitychange', onVis);
      resetAll();
    };
  }, []);

  if (!visible) return null;

  // --- Analog Stick (Delta N64-style floating rim feel) ---
  const updateJoy = (clientX: number, clientY: number) => {
    const el = joyRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = Math.min(rect.width, rect.height) * 0.37;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const len = Math.hypot(dx, dy);
    if (len > maxR) {
      dx = (dx / len) * maxR;
      dy = (dy / len) * maxR;
    }
    setKnobOffset({ x: dx, y: dy });
    const nx = dx / maxR;
    const ny = dy / maxR;
    const mag = Math.hypot(nx, ny);
    if (mag < DEADZONE) {
      onJoystick(0, 0);
    } else {
      const scaled = (mag - DEADZONE) / (1 - DEADZONE);
      onJoystick((nx / mag) * scaled, (ny / mag) * scaled);
    }
  };

  // --- 8-Way Thumb-Sliding D-Pad (Delta GBA/SNES/N64 style) ---
  const updateDpad = (clientX: number, clientY: number) => {
    const el = dpadRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const nx = (clientX - cx) / (rect.width * 0.5);
    const ny = (clientY - cy) / (rect.height * 0.5);
    const mag = Math.hypot(nx, ny);
    if (mag < 0.22) {
      setDpadDir({ x: 0, y: 0 });
      onJoystick(0, 0);
      return;
    }
    const sx = Math.abs(nx) > 0.32 ? Math.sign(nx) : 0;
    const sy = Math.abs(ny) > 0.36 ? Math.sign(ny) : 0;
    const nLen = Math.hypot(sx, sy);
    setDpadDir({ x: sx, y: sy });
    if (nLen > 0) onJoystick(sx / nLen, sy / nLen);
    else onJoystick(0, 0);
  };

  const handleLeftDown = (e: React.PointerEvent) => {
    if (dimmed) return;
    e.stopPropagation();
    e.preventDefault();
    // A fresh touch always takes over: if a previous pointerup was lost,
    // the stick must never stay owned by a dead pointer.
    leftPointerId.current = e.pointerId;
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // capture is a nicety; window handlers still release the stick
    }
    setJoyActive(true);
    tapHaptic();
    if (padMode === 'stick') updateJoy(e.clientX, e.clientY);
    else updateDpad(e.clientX, e.clientY);
  };

  const handleLeftMove = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (e.pointerId !== leftPointerId.current) return;
    if (padMode === 'stick') updateJoy(e.clientX, e.clientY);
    else updateDpad(e.clientX, e.clientY);
  };

  const handleLeftUp = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (e.pointerId !== leftPointerId.current) return;
    leftPointerId.current = null;
    setJoyActive(false);
    setKnobOffset({ x: 0, y: 0 });
    setDpadDir({ x: 0, y: 0 });
    onJoystick(0, 0);
  };

  const releaseBtn = (key: TouchButtonKey, pointerId: number) => {
    btnPointers.current[key].delete(pointerId);
    const isDown = btnPointers.current[key].size > 0;
    setPressedMap((prev) => ({ ...prev, [key]: isDown }));
    onButton(key, isDown);
  };

  const bindBtn = (key: TouchButtonKey) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (dimmed) return;
      e.stopPropagation();
      e.preventDefault();
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        // ignore: window handlers release the button anyway
      }
      const wasDown = btnPointers.current[key].size > 0;
      btnPointers.current[key].add(e.pointerId);
      setPressedMap((prev) => ({ ...prev, [key]: true }));
      if (!wasDown) tapHaptic();
      onButton(key, true);
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.stopPropagation();
      releaseBtn(key, e.pointerId);
    },
    onPointerCancel: (e: React.PointerEvent) => {
      e.stopPropagation();
      releaseBtn(key, e.pointerId);
    },
    onLostPointerCapture: (e: React.PointerEvent) => {
      releaseBtn(key, e.pointerId);
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  const deltaGlass: React.CSSProperties = {
    background: 'linear-gradient(160deg, rgba(255,255,255,0.22) 0%, rgba(28,32,46,0.52) 100%)',
    backdropFilter: 'blur(8px)',
    WebkitBackdropFilter: 'blur(8px)',
    boxShadow: 'inset 0 1px 1px rgba(255,255,255,0.35), inset 0 -2px 4px rgba(0,0,0,0.28), 0 6px 16px rgba(0,0,0,0.32)',
  };

  const faceBtnStyle = (
    accent: string,
    accentGlow: string,
    size: string,
    pressed: boolean,
  ): React.CSSProperties => ({
    width: size,
    height: size,
    borderRadius: '50%',
    background: pressed
      ? `radial-gradient(circle at 40% 35%, ${accent} 0%, ${accentGlow} 100%)`
      : 'linear-gradient(165deg, rgba(255,255,255,0.24) 0%, rgba(24,28,40,0.56) 75%)',
    backdropFilter: 'blur(8px)',
    WebkitBackdropFilter: 'blur(8px)',
    border: `2px solid ${pressed ? 'rgba(255,255,255,0.95)' : accent}`,
    boxShadow: pressed
      ? `0 0 16px ${accentGlow}, inset 0 2px 5px rgba(0,0,0,0.32)`
      : 'inset 0 1px 2px rgba(255,255,255,0.38), inset 0 -2px 4px rgba(0,0,0,0.3), 0 5px 14px rgba(0,0,0,0.34)',
    transform: pressed ? 'scale(0.92)' : 'scale(1)',
    transition: 'transform 55ms ease, box-shadow 55ms ease, background 55ms ease',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    color: '#ffffff',
    lineHeight: 1.05,
    fontFamily: 'system-ui, -apple-system, sans-serif',
    textShadow: '0 1px 3px rgba(0,0,0,0.85)',
    touchAction: 'none',
    userSelect: 'none',
    pointerEvents: 'auto',
    padding: 0,
    cursor: 'pointer',
  });

  const bumperStyle = (pressed: boolean, align: 'left' | 'right'): React.CSSProperties => ({
    ...deltaGlass,
    borderRadius: align === 'left' ? '14px 28px 14px 28px' : '28px 14px 28px 14px',
    border: `2px solid ${pressed ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.45)'}`,
    background: pressed
      ? 'rgba(130, 175, 255, 0.62)'
      : 'linear-gradient(175deg, rgba(255,255,255,0.22) 0%, rgba(24,28,42,0.5) 100%)',
    color: '#f5f8ff',
    padding: 'clamp(7px, 1.4vh, 11px) clamp(18px, 3.8vh, 30px)',
    fontSize: 'clamp(12px, 2.2vh, 15px)',
    fontWeight: 900,
    letterSpacing: 0.6,
    transform: pressed ? 'translateY(2px) scale(0.96)' : 'none',
    transition: 'transform 50ms ease, background 50ms ease',
    pointerEvents: 'auto',
    touchAction: 'none',
    userSelect: 'none',
    cursor: 'pointer',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    textShadow: '0 1px 3px rgba(0,0,0,0.8)',
  });

  const arrowActive = (dx: number, dy: number) =>
    (dx !== 0 && dpadDir.x === dx) || (dy !== 0 && dpadDir.y === dy);

  const btnSize = 'clamp(56px, 15.5vh, 84px)';
  const clusterSize = 'clamp(162px, 42vh, 232px)';

  return (
    <div data-touch-controls="1" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 30, opacity: dimmed ? 0.16 : 1, transition: 'opacity 250ms ease' }}>
      {/* Delta-style top shoulder bumpers (L = Escudo, R = Agarre) */}
      <div
        style={{
          position: 'fixed',
          top: 'max(14px, env(safe-area-inset-top))',
          left: 'max(14px, env(safe-area-inset-left))',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          pointerEvents: 'none',
        }}
      >
        <button type="button" {...bindBtn('shield')} style={bumperStyle(!!pressedMap.shield, 'left')}>
          L · ESCUDO
        </button>
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
            tapHaptic();
            leftPointerId.current = null;
            setJoyActive(false);
            setKnobOffset({ x: 0, y: 0 });
            setDpadDir({ x: 0, y: 0 });
            onJoystick(0, 0);
            setPadMode((m) => (m === 'stick' ? 'dpad' : 'stick'));
          }}
          style={{
            ...deltaGlass,
            borderRadius: 12,
            border: '1.5px solid rgba(255,255,255,0.4)',
            color: '#e6eeff',
            padding: 'clamp(5px, 1vh, 8px) clamp(10px, 2vh, 14px)',
            fontSize: 'clamp(10px, 1.8vh, 12px)',
            fontWeight: 800,
            pointerEvents: 'auto',
            touchAction: 'none',
            userSelect: 'none',
            cursor: 'pointer',
          }}
        >
          {padMode === 'stick' ? 'STICK' : 'CRUCETA'}
        </button>
      </div>

      <div
        style={{
          position: 'fixed',
          bottom: 'calc(max(14px, env(safe-area-inset-bottom)) + clamp(174px, 44vh, 246px))',
          right: 'max(14px, env(safe-area-inset-right))',
          pointerEvents: 'none',
        }}
      >
        <button type="button" {...bindBtn('grab')} style={bumperStyle(!!pressedMap.grab, 'right')}>
          R · AGARRE
        </button>
      </div>

      {/* Left Directional Area: Switchable Analog Stick or 8-Way D-Pad */}
      <div
        style={{
          position: 'fixed',
          left: 'max(16px, env(safe-area-inset-left))',
          bottom: 'max(16px, env(safe-area-inset-bottom))',
          width: 'clamp(138px, 36vh, 210px)',
          height: 'clamp(138px, 36vh, 210px)',
          pointerEvents: 'none',
        }}
      >
        {padMode === 'stick' ? (
          <div
            ref={joyRef}
            onPointerDown={handleLeftDown}
            onPointerMove={handleLeftMove}
            onPointerUp={handleLeftUp}
            onPointerCancel={handleLeftUp}
            onLostPointerCapture={handleLeftUp}
            onContextMenu={(e) => e.preventDefault()}
            style={{
              ...deltaGlass,
              width: '100%',
              height: '100%',
              borderRadius: '50%',
              border: `2.5px solid rgba(255,255,255,${joyActive ? 0.85 : 0.48})`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              position: 'relative',
              pointerEvents: 'auto',
              touchAction: 'none',
            }}
          >
            <div
              style={{
                width: '38%',
                height: '38%',
                borderRadius: '50%',
                background: joyActive
                  ? 'radial-gradient(circle at 38% 32%, rgba(255,255,255,0.95), rgba(145,170,215,0.78) 70%)'
                  : 'radial-gradient(circle at 38% 32%, rgba(235,242,255,0.82), rgba(105,124,160,0.62) 72%)',
                border: '2px solid rgba(255,255,255,0.9)',
                boxShadow: '0 4px 12px rgba(0,0,0,0.38)',
                transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
                transition: joyActive ? 'none' : 'transform 110ms cubic-bezier(0.2, 0.9, 0.3, 1.2)',
                pointerEvents: 'none',
              }}
            />
          </div>
        ) : (
          <div
            ref={dpadRef}
            onPointerDown={handleLeftDown}
            onPointerMove={handleLeftMove}
            onPointerUp={handleLeftUp}
            onPointerCancel={handleLeftUp}
            onLostPointerCapture={handleLeftUp}
            onContextMenu={(e) => e.preventDefault()}
            style={{
              width: '100%',
              height: '100%',
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'auto',
              touchAction: 'none',
            }}
          >
            {/* Classic Delta-style frosted D-Pad cross */}
            <svg width="96%" height="96%" viewBox="0 0 120 120" style={{ filter: 'drop-shadow(0 5px 12px rgba(0,0,0,0.38))' }}>
              <path
                d="M42,8 H78 A6,6 0 0 1 84,14 V36 H106 A6,6 0 0 1 112,42 V78 A6,6 0 0 1 106,84 H84 V106 A6,6 0 0 1 78,112 H42 A6,6 0 0 1 36,106 V84 H14 A6,6 0 0 1 8,78 V42 A6,6 0 0 1 14,36 H36 V14 A6,6 0 0 1 42,8 Z"
                fill="rgba(34,38,52,0.62)"
                stroke="rgba(255,255,255,0.48)"
                strokeWidth="2.5"
              />
              {/* Directional active highlights */}
              <polygon points="60,16 50,32 70,32" fill={arrowActive(0, -1) ? '#ffe04d' : 'rgba(255,255,255,0.55)'} />
              <polygon points="60,104 50,88 70,88" fill={arrowActive(0, 1) ? '#ffe04d' : 'rgba(255,255,255,0.55)'} />
              <polygon points="16,60 32,50 32,70" fill={arrowActive(-1, 0) ? '#ffe04d' : 'rgba(255,255,255,0.55)'} />
              <polygon points="104,60 88,50 88,70" fill={arrowActive(1, 0) ? '#ffe04d' : 'rgba(255,255,255,0.55)'} />
              <circle cx="60" cy="60" r="10" fill="rgba(18,22,34,0.6)" stroke="rgba(255,255,255,0.2)" strokeWidth="1.5" />
            </svg>
          </div>
        )}
      </div>

      {/* Right Diamond Action Cluster (Delta-inspired A/B/X/Y layout) */}
      <div
        style={{
          position: 'fixed',
          right: 'max(16px, env(safe-area-inset-right))',
          bottom: 'max(16px, env(safe-area-inset-bottom))',
          width: clusterSize,
          height: clusterSize,
          pointerEvents: 'none',
        }}
      >
        {/* Top (X): SALTO */}
        <button
          type="button"
          {...bindBtn('jump')}
          style={{
            ...faceBtnStyle('rgba(92,224,136,0.9)', 'rgba(30,158,76,0.85)', btnSize, !!pressedMap.jump),
            position: 'absolute',
            top: 0,
            left: '50%',
            transform: `translateX(-50%) ${pressedMap.jump ? 'scale(0.92)' : 'scale(1)'}`,
          }}
        >
          <span style={{ fontSize: 'clamp(10px, 2.2vh, 13px)', fontWeight: 900, letterSpacing: 0.4 }}>SALTO</span>
        </button>

        {/* Left (Y): ESCUDO */}
        <button
          type="button"
          {...bindBtn('shield')}
          style={{
            ...faceBtnStyle('rgba(105,178,255,0.9)', 'rgba(38,108,214,0.85)', btnSize, !!pressedMap.shield),
            position: 'absolute',
            left: 0,
            top: '50%',
            transform: `translateY(-50%) ${pressedMap.shield ? 'scale(0.92)' : 'scale(1)'}`,
          }}
        >
          <span style={{ fontSize: 'clamp(10px, 2vh, 12px)', fontWeight: 900, letterSpacing: 0.3 }}>ESCUDO</span>
        </button>

        {/* Right (A): GOLPE */}
        <button
          type="button"
          {...bindBtn('attack')}
          style={{
            ...faceBtnStyle('rgba(255,112,78,0.94)', 'rgba(219,58,34,0.9)', btnSize, !!pressedMap.attack),
            position: 'absolute',
            right: 0,
            top: '50%',
            transform: `translateY(-50%) ${pressedMap.attack ? 'scale(0.92)' : 'scale(1)'}`,
          }}
        >
          <span style={{ fontSize: 'clamp(11px, 2.3vh, 14px)', fontWeight: 900, letterSpacing: 0.4 }}>GOLPE</span>
        </button>

        {/* Bottom (B): ESPECIAL */}
        <button
          type="button"
          {...bindBtn('special')}
          style={{
            ...faceBtnStyle('rgba(196,120,255,0.92)', 'rgba(130,48,204,0.88)', btnSize, !!pressedMap.special),
            position: 'absolute',
            bottom: 0,
            left: '50%',
            transform: `translateX(-50%) ${pressedMap.special ? 'scale(0.92)' : 'scale(1)'}`,
          }}
        >
          <span style={{ fontSize: 'clamp(9px, 1.85vh, 11px)', fontWeight: 900, letterSpacing: 0.2 }}>ESPECIAL</span>
        </button>
      </div>
    </div>
  );
};
