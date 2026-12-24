import React, { useEffect, useRef, useState } from 'react';
import { PWAInstallButton } from './components/PWAInstallButton';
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

function shieldBarColor(ratio: number): string {
  if (ratio < 0.28) return '#ff4f42';
  if (ratio < 0.5) return '#ffbf3b';
  return '#66c2ff';
}

const HudPanel: React.FC<{ fighter: FighterHudState; alignRight?: boolean }> = ({ fighter, alignRight }) => {
  const flash = fighter.hitFlash ?? 0;
  const popScale = 1 + flash * 0.08;
  const jitterX = flash > 0.15 ? Math.sin(flash * 42) * 5 * flash : 0;
  return (
    <div
      style={{
        ...hudBoxBase,
        border: `3px solid ${flash > 0.2 ? '#ff664d' : fighter.accentHex}`,
        background:
          flash > 0.15
            ? `rgba(${Math.round(13 + 120 * flash)}, 23, 56, 0.86)`
            : 'rgba(13, 23, 56, 0.78)',
        textAlign: alignRight ? 'right' : 'left',
        transform: `translateX(${jitterX}px) scale(${popScale})`,
        transition: 'transform 60ms ease, background 80ms ease',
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
      <div
        style={{
          marginTop: 5,
          height: 5,
          width: '100%',
          borderRadius: 99,
          background: 'rgba(255,255,255,0.16)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${Math.round((fighter.shieldRatio ?? 1) * 100)}%`,
            background: shieldBarColor(fighter.shieldRatio ?? 1),
            marginLeft: alignRight ? 'auto' : 0,
            transition: 'width 80ms linear, background 120ms ease',
          }}
        />
      </div>
    </div>
  );
};

const OffscreenIndicator: React.FC<{ fighter: FighterHudState }> = ({ fighter }) => {
  const off = fighter.offscreen;
  if (!off || !off.visible) return null;
  return (
    <div
      style={{
        position: 'fixed',
        left: `${off.xPct}%`,
        top: `${off.yPct}%`,
        transform: 'translate(-50%, -50%)',
        zIndex: 24,
        pointerEvents: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          width: 44,
          height: 44,
          borderRadius: '50%',
          background: 'rgba(12, 20, 48, 0.88)',
          border: `3px solid ${fighter.accentHex}`,
          boxShadow: '0 4px 14px rgba(0,0,0,0.45)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#fff',
          fontWeight: 900,
          fontSize: 11,
          lineHeight: 1.05,
        }}
      >
        <span>{fighter.name.slice(0, 2).toUpperCase()}</span>
        <span style={{ color: percentColor(fighter.percent), fontSize: 10 }}>{fighter.percent}%</span>
      </div>
      <div
        style={{
          position: 'absolute',
          width: 0,
          height: 0,
          borderLeft: '7px solid transparent',
          borderRight: '7px solid transparent',
          borderBottom: `10px solid ${fighter.accentHex}`,
          transform: `rotate(${off.angleDeg + 90}deg) translateY(-28px)`,
        }}
      />
    </div>
  );
};

export function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [snap, setSnap] = useState<GameSnapshot | null>(null);
  const [lockHint, setLockHint] = useState(false);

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

      {/* Brief KO / Final Smash screen flash */}
      {snap && snap.screenFlash > 0.01 && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: '#fff7d6',
            opacity: Math.min(0.65, snap.screenFlash * 0.72),
            pointerEvents: 'none',
            zIndex: 28,
          }}
        />
      )}

      {/* Off-screen fighter directional indicators */}
      {snap && snap.state === 'fight' && (
        <>
          {snap.player && <OffscreenIndicator fighter={snap.player} />}
          {snap.cpu && <OffscreenIndicator fighter={snap.cpu} />}
        </>
      )}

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
          {snap.state === 'menu' && <PWAInstallButton />}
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
          {snap.demo && (
            <div
              style={{
                position: 'fixed',
                top: 'clamp(96px, 14vh, 118px)',
                left: '50%',
                transform: 'translateX(-50%)',
                width: 'min(480px, 90vw)',
                background: snap.demo.completedFlash ? 'rgba(22, 108, 56, 0.92)' : 'rgba(12, 22, 54, 0.88)',
                border: `3px solid ${snap.demo.finished || snap.demo.completedFlash ? '#59e88c' : '#ffd940'}`,
                borderRadius: 18,
                padding: '10px 16px',
                zIndex: 35,
                boxShadow: '0 8px 24px rgba(0,0,0,0.42)',
                fontFamily: 'system-ui, -apple-system, sans-serif',
                transition: 'background 140ms ease, border-color 140ms ease',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <span style={{ color: '#ffe040', fontSize: 13, fontWeight: 900, letterSpacing: 0.5 }}>
                  DEMO · PASO {snap.demo.finished ? snap.demo.totalSteps : snap.demo.stepIndex + 1}/{snap.demo.totalSteps}
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  {!snap.demo.finished && (
                    <button
                      type="button"
                      onClick={() => engineRef.current?.skipDemoStep()}
                      style={{
                        background: 'rgba(255,255,255,0.16)',
                        color: '#fff',
                        border: '1.5px solid rgba(255,255,255,0.45)',
                        borderRadius: 8,
                        padding: '3px 9px',
                        fontSize: 11,
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      Saltar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => engineRef.current?.backToMenu()}
                    style={{
                      background: 'rgba(219, 64, 52, 0.72)',
                      color: '#fff',
                      border: '1.5px solid rgba(255,255,255,0.5)',
                      borderRadius: 8,
                      padding: '3px 9px',
                      fontSize: 11,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    Menú
                  </button>
                </div>
              </div>
              <div style={{ color: '#fff', fontSize: 'clamp(15px, 2.3vw, 19px)', fontWeight: 900, marginTop: 4 }}>
                {snap.demo.title}
                <span style={{ color: '#7dffb2', fontSize: 13, marginLeft: 8 }}>{snap.demo.progress}</span>
              </div>
              <div style={{ color: '#e6f0ff', fontSize: 'clamp(12px, 1.8vw, 14px)', marginTop: 2 }}>
                {snap.demo.instruction}
              </div>
              <div style={{ color: '#ffd966', fontSize: 'clamp(11px, 1.6vw, 13px)', fontWeight: 800, marginTop: 5 }}>
                {snap.demo.controlsHint}
              </div>
              <div
                style={{
                  marginTop: 7,
                  height: 5,
                  borderRadius: 99,
                  background: 'rgba(255,255,255,0.18)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${Math.round(((snap.demo.finished ? snap.demo.totalSteps : snap.demo.stepIndex) / snap.demo.totalSteps) * 100)}%`,
                    background: '#59e88c',
                    transition: 'width 200ms ease',
                  }}
                />
              </div>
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

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'center', width: '100%' }}>
              <button
                type="button"
                onClick={() => engineRef.current?.toggleMode()}
                style={{ ...menuBtnStyle, fontSize: 'clamp(15px, 2.1vw, 22px)', minWidth: 'min(360px, 85vw)' }}
              >
                {snap.gameMode === 'arcade' ? 'Modo: ARCADE por niveles' : 'Modo: combate suelto'}
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.startDemo()}
                style={{
                  ...menuBtnStyle,
                  background: 'rgba(24, 108, 64, 0.92)',
                  borderColor: '#66f2a3',
                  fontSize: 'clamp(15px, 2.1vw, 22px)',
                  minWidth: 'min(250px, 85vw)',
                }}
              >
                Demo: aprender controles
              </button>
              <button
                type="button"
                onClick={() => {
                  if (snap.colinasUnlocked) {
                    setLockHint(false);
                    engineRef.current?.startExtraColinas();
                  } else {
                    setLockHint(true);
                    window.setTimeout(() => setLockHint(false), 3200);
                  }
                }}
                style={{
                  ...menuBtnStyle,
                  background: snap.colinasUnlocked ? 'rgba(28, 138, 62, 0.95)' : 'rgba(22, 32, 58, 0.85)',
                  borderColor: snap.colinasUnlocked ? '#ffe040' : 'rgba(180, 196, 224, 0.45)',
                  color: snap.colinasUnlocked ? '#fffdf0' : '#c6d4ea',
                  fontSize: 'clamp(14px, 1.9vw, 20px)',
                  minWidth: 'min(290px, 85vw)',
                }}
              >
                {snap.colinasUnlocked ? '★ Extra: Colinas de la Patrulla' : '🔒 Colinas de la Patrulla'}
              </button>
            </div>
            {lockHint && !snap.colinasUnlocked && (
              <div style={{ color: '#ffe066', fontSize: 'clamp(13px, 1.8vw, 17px)', fontWeight: 800, textAlign: 'center', ...outlineText }}>
                Vence al Super Papita Dorado en modo Arcade para desbloquear Colinas de la Patrulla.
              </div>
            )}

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
              Stick/Cruceta o WASD · Espacio salto · J golpe (mantén: smash) · K especial
              <br />
              L escudo (con dirección: esquiva) · U / R agarre · Bola Smash = Final Smash · 3 vidas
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
