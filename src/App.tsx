import React, { useEffect, useRef, useState } from 'react';
import { TouchControls } from './components/TouchControls';
import { GameEngine } from './game/engine';
import { CHAR_NAMES, CHAR_ORDER, type FighterHudState, type GameSnapshot } from './game/types';

function percentColor(percent: number): string {
  const t = Math.max(0, Math.min(1, percent / 130));
  const r = 255;
  const g = Math.round(255 + (64 - 255) * t);
  const b = Math.round(255 + (51 - 255) * t);
  return `rgb(${r},${g},${b})`;
}

const hudBoxBase: React.CSSProperties = {
  background: 'rgba(13, 23, 56, 0.78)',
  borderRadius: 20,
  padding: '10px 18px',
  minWidth: 'clamp(170px, 24vw, 310px)',
  boxShadow: '0 3px 10px rgba(0,0,0,0.45)',
  fontFamily: 'system-ui, -apple-system, sans-serif',
  pointerEvents: 'none',
};

const menuBtnStyle: React.CSSProperties = {
  background: 'rgba(26, 41, 87, 0.92)',
  color: '#ffffff',
  border: '3px solid #ffd940',
  borderRadius: 16,
  padding: '12px 20px',
  fontWeight: 800,
  cursor: 'pointer',
  fontFamily: 'system-ui, -apple-system, sans-serif',
  boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
};

const outlineText: React.CSSProperties = {
  textShadow: '2px 2px 0 rgba(10,15,40,0.9), -2px -2px 0 rgba(10,15,40,0.9), 2px -2px 0 rgba(10,15,40,0.9), -2px 2px 0 rgba(10,15,40,0.9)',
};

const HudPanel: React.FC<{ fighter: FighterHudState; alignRight?: boolean }> = ({ fighter, alignRight }) => (
  <div
    style={{
      ...hudBoxBase,
      border: `3px solid ${fighter.accentHex}`,
      textAlign: alignRight ? 'right' : 'left',
    }}
  >
    <div style={{ fontSize: 'clamp(14px, 2vw, 22px)', fontWeight: 900, color: '#ffffff', ...outlineText }}>
      {fighter.name}
      {fighter.finalReady && (
        <span style={{ color: '#ffe640', marginLeft: 10 }}>FINAL!</span>
      )}
    </div>
    <div
      style={{
        fontSize: 'clamp(22px, 3vw, 34px)',
        fontWeight: 900,
        color: percentColor(fighter.percent),
        lineHeight: 1.15,
        ...outlineText,
      }}
    >
      {fighter.percent}%
      <span style={{ fontSize: 'clamp(13px, 1.8vw, 20px)', marginLeft: 14, color: '#f0f4ff' }}>
        Vidas x{fighter.lives}
      </span>
    </div>
  </div>
);

export function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [snap, setSnap] = useState<GameSnapshot | null>(null);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new GameEngine(el, setSnap);
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden', background: '#73bff2' }}>
      <div ref={mountRef} style={{ position: 'absolute', inset: 0 }} />

      {/* Top-right utility buttons (always accessible like main.gd) */}
      {snap && (
        <div style={{ position: 'fixed', top: 14, right: 14, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8, zIndex: 25 }}>
          <button
            type="button"
            onClick={() => engineRef.current?.resetCamera()}
            style={{ ...menuBtnStyle, padding: '8px 18px', fontSize: 18, opacity: 0.88, minWidth: 146 }}
          >
            Vista
          </button>
          <button
            type="button"
            onClick={() => engineRef.current?.toggleMute()}
            style={{ ...menuBtnStyle, padding: '7px 16px', fontSize: 16, opacity: 0.88, minWidth: 146 }}
          >
            {snap.muted ? 'Sonido: OFF' : 'Sonido: ON'}
          </button>
          {snap.state === 'fight' && (
            <div style={{ color: 'rgba(255,255,255,0.88)', fontSize: 13, fontWeight: 700, ...outlineText }}>
              Arrastra: cámara · C: vista
            </div>
          )}
        </div>
      )}

      {/* Fight HUD */}
      {snap && snap.state !== 'menu' && (
        <>
          <div
            style={{
              position: 'fixed',
              top: 12,
              left: '50%',
              transform: 'translateX(-50%)',
              display: 'flex',
              gap: 14,
              zIndex: 20,
              pointerEvents: 'none',
            }}
          >
            {snap.player && <HudPanel fighter={snap.player} />}
            {snap.cpu && <HudPanel fighter={snap.cpu} alignRight />}
          </div>
          {snap.levelLabel && (
            <div
              style={{
                position: 'fixed',
                top: 14,
                left: 16,
                color: '#ffe666',
                fontSize: 'clamp(13px, 1.8vw, 20px)',
                fontWeight: 900,
                zIndex: 20,
                pointerEvents: 'none',
                maxWidth: '28vw',
                ...outlineText,
              }}
            >
              {snap.levelLabel}
            </div>
          )}
        </>
      )}

      {/* Action banner (3-2-1, ¡A LUCHAR!, ¡K.O.!, items, etc.) */}
      {snap && snap.banner && (
        <div
          style={{
            position: 'fixed',
            top: '22%',
            left: '50%',
            transform: 'translateX(-50%)',
            color: '#ffe64d',
            fontSize: 'clamp(30px, 6vw, 68px)',
            fontWeight: 900,
            textAlign: 'center',
            zIndex: 26,
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
            textShadow: '3px 3px 0 #591f00, -3px -3px 0 #591f00, 3px -3px 0 #591f00, -3px 3px 0 #591f00',
          }}
        >
          {snap.banner}
        </div>
      )}

      {/* Multitouch controls during fight */}
      {snap && snap.state === 'fight' && (
        <TouchControls
          onJoystick={(x, y) => engineRef.current?.setJoystick(x, y)}
          onButton={(k, pressed) => engineRef.current?.setTouchButton(k, pressed)}
        />
      )}

      {/* Versus splash overlay */}
      {snap && snap.versusVisible && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(8, 13, 41, 0.88)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 45,
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              color: '#ffe040',
              fontSize: 'clamp(30px, 5vw, 62px)',
              fontWeight: 900,
              textAlign: 'center',
              whiteSpace: 'pre-line',
              ...outlineText,
            }}
          >
            {snap.versusTitle}
          </div>
          <div style={{ color: '#ffffff', fontSize: 'clamp(18px, 2.8vw, 34px)', fontWeight: 800, marginTop: 18, ...outlineText }}>
            {snap.versusSub}
          </div>
        </div>
      )}

      {/* Main Title / Fighter Selection Menu */}
      {snap && snap.state === 'menu' && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 40,
            padding: 16,
          }}
        >
          <div
            style={{
              width: 'min(1120px, 96vw)',
              background: 'rgba(10, 20, 51, 0.62)',
              border: '3px solid rgba(255, 217, 64, 0.85)',
              borderRadius: 28,
              padding: 'clamp(20px, 4vw, 40px) clamp(16px, 3vw, 34px)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 18,
              boxShadow: '0 14px 42px rgba(0,0,0,0.45)',
            }}
          >
            <h1
              style={{
                margin: 0,
                fontSize: 'clamp(32px, 6vw, 72px)',
                fontWeight: 900,
                color: '#ffe040',
                textAlign: 'center',
                letterSpacing: 1,
                ...outlineText,
              }}
            >
              SUPER PAPITA SMASH
            </h1>
            <div style={{ color: '#ffffff', fontSize: 'clamp(16px, 2.4vw, 28px)', fontWeight: 800, textAlign: 'center', ...outlineText }}>
              {snap.gameMode === 'arcade'
                ? 'Elige luchador: vence a los demás, cada uno en su sitio'
                : 'Elige luchador: rival al azar en su escenario'}
            </div>

            <button
              type="button"
              onClick={() => engineRef.current?.toggleMode()}
              style={{ ...menuBtnStyle, fontSize: 'clamp(16px, 2.2vw, 24px)', minWidth: 'min(480px, 85vw)' }}
            >
              {snap.gameMode === 'arcade' ? 'Modo: ARCADE por niveles' : 'Modo: combate suelto'}
            </button>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                gap: 12,
                width: '100%',
                marginTop: 6,
              }}
            >
              {CHAR_ORDER.map((cid) => (
                <button
                  key={cid}
                  type="button"
                  onClick={() => engineRef.current?.chooseFighter(cid)}
                  style={{
                    ...menuBtnStyle,
                    fontSize: 'clamp(16px, 1.9vw, 23px)',
                    padding: '22px 14px',
                  }}
                >
                  {CHAR_NAMES[cid]}
                </button>
              ))}
            </div>

            <div
              style={{
                color: '#ebf5ff',
                fontSize: 'clamp(12px, 1.6vw, 18px)',
                fontWeight: 700,
                textAlign: 'center',
                lineHeight: 1.45,
                marginTop: 4,
                ...outlineText,
              }}
            >
              Joystick o WASD · Espacio salto · J golpe (mantén: smash) · K especial
              <br />
              L escudo (con dirección: esquiva; con golpe: agarre) · Bola Smash = Final Smash · 3 vidas
            </div>
          </div>
        </div>
      )}

      {/* Match Over / Victory / Next Level overlay */}
      {snap && snap.overVisible && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(6, 12, 32, 0.55)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 18,
            zIndex: 42,
            padding: 16,
          }}
        >
          <div style={{ color: '#ffe040', fontSize: 'clamp(30px, 5.5vw, 62px)', fontWeight: 900, textAlign: 'center', ...outlineText }}>
            {snap.overTitle}
          </div>
          {snap.overSubtitle && (
            <div style={{ color: '#ffffff', fontSize: 'clamp(18px, 2.5vw, 30px)', fontWeight: 800, textAlign: 'center', ...outlineText }}>
              {snap.overSubtitle}
            </div>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, justifyContent: 'center', marginTop: 12 }}>
            <button
              type="button"
              onClick={() => engineRef.current?.onOverPrimary()}
              style={{ ...menuBtnStyle, fontSize: 'clamp(18px, 2.6vw, 30px)', minWidth: 260, padding: '16px 28px' }}
            >
              {snap.overPrimaryText}
            </button>
            <button
              type="button"
              onClick={() => engineRef.current?.backToMenu()}
              style={{ ...menuBtnStyle, fontSize: 'clamp(18px, 2.6vw, 30px)', minWidth: 260, padding: '16px 28px' }}
            >
              {snap.overSecondaryText}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
