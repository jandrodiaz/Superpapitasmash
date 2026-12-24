import React, { useEffect, useRef, useState } from 'react';

interface TouchControlsProps {
  onJoystick: (x: number, y: number) => void;
  onButton: (key: 'jump' | 'attack' | 'special' | 'shield', pressed: boolean) => void;
}

const DEADZONE = 0.12;

export const TouchControls: React.FC<TouchControlsProps> = ({ onJoystick, onButton }) => {
  const [visible, setVisible] = useState(false);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [joyActive, setJoyActive] = useState(false);
  const [pressedMap, setPressedMap] = useState<Record<string, boolean>>({});
  const joyRef = useRef<HTMLDivElement>(null);
  const joyPointerId = useRef<number | null>(null);
  const btnPointers = useRef<Record<string, Set<number>>>({
    jump: new Set(),
    attack: new Set(),
    special: new Set(),
    shield: new Set(),
  });

  useEffect(() => {
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    setVisible(isTouch);
  }, []);

  if (!visible) return null;

  const updateJoy = (clientX: number, clientY: number) => {
    const el = joyRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = Math.min(rect.width, rect.height) * 0.36;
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

  const handleJoyDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (joyPointerId.current !== null) return;
    joyPointerId.current = e.pointerId;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setJoyActive(true);
    updateJoy(e.clientX, e.clientY);
  };

  const handleJoyMove = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (e.pointerId !== joyPointerId.current) return;
    updateJoy(e.clientX, e.clientY);
  };

  const handleJoyUp = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (e.pointerId !== joyPointerId.current) return;
    joyPointerId.current = null;
    setJoyActive(false);
    setKnobOffset({ x: 0, y: 0 });
    onJoystick(0, 0);
  };

  const bindBtn = (key: 'jump' | 'attack' | 'special' | 'shield') => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.stopPropagation();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      btnPointers.current[key].add(e.pointerId);
      const isDown = btnPointers.current[key].size > 0;
      setPressedMap((prev) => ({ ...prev, [key]: isDown }));
      onButton(key, isDown);
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.stopPropagation();
      btnPointers.current[key].delete(e.pointerId);
      const isDown = btnPointers.current[key].size > 0;
      setPressedMap((prev) => ({ ...prev, [key]: isDown }));
      onButton(key, isDown);
    },
    onPointerCancel: (e: React.PointerEvent) => {
      e.stopPropagation();
      btnPointers.current[key].delete(e.pointerId);
      const isDown = btnPointers.current[key].size > 0;
      setPressedMap((prev) => ({ ...prev, [key]: isDown }));
      onButton(key, isDown);
    },
  });

  const btnStyle = (bg: string, size: string, pressed: boolean): React.CSSProperties => ({
    width: size,
    height: size,
    borderRadius: '50%',
    background: bg,
    border: `${pressed ? 4 : 3}px solid rgba(255,255,255,${pressed ? 0.95 : 0.7})`,
    boxShadow: '0 6px 14px rgba(0,0,0,0.35)',
    transform: pressed ? 'scale(1.07)' : 'scale(1)',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    color: '#fff',
    fontWeight: 900,
    fontSize: 'clamp(10px, 2.2vh, 14px)',
    textShadow: '1px 1px 4px rgba(0,0,0,0.85)',
    touchAction: 'none',
    userSelect: 'none',
    pointerEvents: 'auto',
  });

  return (
    <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 30 }}>
      {/* Virtual 360° Joystick */}
      <div
        ref={joyRef}
        onPointerDown={handleJoyDown}
        onPointerMove={handleJoyMove}
        onPointerUp={handleJoyUp}
        onPointerCancel={handleJoyUp}
        style={{
          position: 'fixed',
          left: 'clamp(14px, 3.5vh, 34px)',
          bottom: 'clamp(14px, 3.5vh, 34px)',
          width: 'clamp(130px, 34vh, 220px)',
          height: 'clamp(130px, 34vh, 220px)',
          borderRadius: '50%',
          background: 'rgba(13, 46, 115, 0.45)',
          border: `4px solid rgba(255,255,255,${joyActive ? 0.85 : 0.55})`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          pointerEvents: 'auto',
          touchAction: 'none',
        }}
      >
        <div
          style={{
            width: '38%',
            height: '38%',
            borderRadius: '50%',
            background: joyActive ? 'rgba(38, 115, 242, 0.9)' : 'rgba(51, 102, 204, 0.75)',
            border: '3px solid rgba(255,255,255,0.9)',
            transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
            pointerEvents: 'none',
          }}
        />
      </div>

      {/* Right-side action buttons matching touch_button.gd */}
      <div
        style={{
          position: 'fixed',
          right: 'clamp(14px, 3.5vh, 34px)',
          bottom: 'clamp(14px, 3.5vh, 34px)',
          display: 'grid',
          gridTemplateColumns: 'auto auto',
          gap: 'clamp(10px, 2.5vh, 20px)',
          alignItems: 'end',
        }}
      >
        <button type="button" {...bindBtn('special')} style={btnStyle('rgba(140,51,191,0.58)', 'clamp(68px,19vh,118px)', !!pressedMap.special)}>
          <svg width="36%" height="36%" viewBox="0 0 64 64">
            <polygon points="32,4 40,24 60,32 40,40 32,60 24,40 4,32 24,24" fill="#ffe659" />
            <circle cx="32" cy="32" r="8" fill="#ffffff" />
          </svg>
          <span>ESPECIAL</span>
        </button>
        <button type="button" {...bindBtn('shield')} style={btnStyle('rgba(31,97,217,0.58)', 'clamp(68px,19vh,118px)', !!pressedMap.shield)}>
          <svg width="36%" height="36%" viewBox="0 0 64 64">
            <polygon points="32,6 54,16 54,36 32,58 10,36 10,16" fill="#a6e0ff" />
            <polygon points="32,14 46,21 46,34 32,50 18,34 18,21" fill="#1f61d9" />
            <circle cx="32" cy="31" r="6" fill="#ffffff" />
          </svg>
          <span>ESCUDO</span>
        </button>
        <button type="button" {...bindBtn('attack')} style={btnStyle('rgba(217,77,31,0.58)', 'clamp(74px,21vh,128px)', !!pressedMap.attack)}>
          <svg width="38%" height="38%" viewBox="0 0 64 64">
            <polygon
              points="32,4 39,20 55,14 46,28 60,36 43,40 44,57 32,45 20,57 21,40 4,36 18,28 9,14 25,20"
              fill="#ffffff"
            />
            <circle cx="32" cy="32" r="9" fill="#d94d1f" />
          </svg>
          <span>GOLPE</span>
        </button>
        <button type="button" {...bindBtn('jump')} style={btnStyle('rgba(26,158,77,0.58)', 'clamp(80px,23vh,138px)', !!pressedMap.jump)}>
          <svg width="38%" height="38%" viewBox="0 0 64 64">
            <polygon points="32,6 56,34 42,34 42,58 22,58 22,34 8,34" fill="#ffffff" />
          </svg>
          <span>SALTO</span>
        </button>
      </div>
    </div>
  );
};
