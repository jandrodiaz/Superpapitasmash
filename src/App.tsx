import React, { useEffect, useRef, useState } from 'react';
import { PWAInstallButton } from './components/PWAInstallButton';
import { TouchControls } from './components/TouchControls';
import { GameEngine } from './game/engine';
import { NetSession, normalizeRoomCode, type NetMessage } from './game/net';
import { PAD_ACTIONS, padBindingName, type PadActionId } from './game/pad';
import {
  CHAR_NAMES,
  CHAR_ORDER,
  STAGE_NAMES,
  STAGE_ORDER,
  type CharId,
  type FighterHudState,
  type GameSnapshot,
  type StageId,
} from './game/types';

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

type NetPhase = 'off' | 'creating' | 'waiting' | 'joining' | 'lobby' | 'fighting';

export function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [snap, setSnap] = useState<GameSnapshot | null>(null);
  const [lockHint, setLockHint] = useState(false);
  const [stageSel, setStageSel] = useState<StageId>('colina');

  // --- Mando físico ---
  const [padOpen, setPadOpen] = useState(false);
  const [padConnected, setPadConnected] = useState(false);
  const [padToast, setPadToast] = useState('');
  const [padListening, setPadListening] = useState<PadActionId | null>(null);
  const [padDimTouch, setPadDimTouch] = useState(false);
  const [, setDiagTick] = useState(0);
  const padToastTimer = useRef<number | null>(null);
  const touchOverrideAt = useRef(0);
  const prevMenuHeld = useRef(false);

  // --- Two-device versus state ---
  const netRef = useRef<NetSession | null>(null);
  const [netPhase, setNetPhase] = useState<NetPhase>('off');
  const [netRole, setNetRole] = useState<'host' | 'guest' | null>(null);
  const [roomCode, setRoomCode] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [myChar, setMyChar] = useState<CharId>('papita');
  const [remoteChar, setRemoteChar] = useState<CharId | null>(null);
  const [netStage, setNetStage] = useState<StageId>('colina');
  const [netMsg, setNetMsg] = useState('');
  const netStateRef = useRef({ myChar, remoteChar, netStage, netRole, netPhase });
  netStateRef.current = { myChar, remoteChar, netStage, netRole, netPhase };

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new GameEngine(el, setSnap);
    engineRef.current = engine;
    engine.pad.setStatusListener((connected) => {
      setPadConnected(connected);
      setPadToast(
        connected
          ? 'Mando conectado. Stick izquierdo para moverte; asigna botones en «Mando físico».'
          : 'Mando desconectado.',
      );
      if (padToastTimer.current) window.clearTimeout(padToastTimer.current);
      padToastTimer.current = window.setTimeout(() => setPadToast(''), 3400);
    });
    // Test/debug hook (also handy from the browser console).
    (window as unknown as { __sps?: unknown }).__sps = { engine, getNet: () => netRef.current };
    const sala = new URLSearchParams(window.location.search).get('sala');
    if (sala) setJoinCode(normalizeRoomCode(sala));
    return () => {
      engine.dispose();
      engineRef.current = null;
      netRef.current?.destroy();
    };
  }, []);

  const leaveNet = (message = '') => {
    netRef.current?.send({ t: 'bye' });
    netRef.current?.destroy();
    netRef.current = null;
    setNetPhase('off');
    setNetRole(null);
    setRemoteChar(null);
    setRoomCode('');
    setNetMsg(message);
    engineRef.current?.backToMenu();
  };

  const startNetFight = (hostChar: CharId, guestChar: CharId, stage: StageId) => {
    const role = netStateRef.current.netRole;
    if (!role) return;
    setNetPhase('fighting');
    engineRef.current?.startVersus(
      role === 'host' ? hostChar : guestChar,
      role === 'host' ? guestChar : hostChar,
      stage,
      role,
    );
  };

  const handleNetMessage = (msg: NetMessage) => {
    const st = netStateRef.current;
    switch (msg.t) {
      case 'hello':
      case 'char':
        setRemoteChar(msg.char);
        if (st.netRole === 'host') {
          netRef.current?.send({ t: 'char', char: st.myChar });
          netRef.current?.send({ t: 'stage', stage: st.netStage });
        }
        break;
      case 'stage':
        setNetStage(msg.stage);
        break;
      case 'start':
        startNetFight(msg.hostChar, msg.guestChar, msg.stage);
        break;
      case 'input':
        engineRef.current?.setRemoteInput(msg.input);
        break;
      case 'state':
        engineRef.current?.applyNetState(msg.state);
        break;
      case 'rematch':
        if (st.netRole === 'host' && st.remoteChar) {
          netRef.current?.send({ t: 'start', hostChar: st.myChar, guestChar: st.remoteChar, stage: st.netStage });
          startNetFight(st.myChar, st.remoteChar, st.netStage);
        }
        break;
      case 'bye':
        leaveNet('El otro dispositivo salió de la sala.');
        break;
    }
  };

  const makeNet = () =>
    new NetSession({
      onMessage: handleNetMessage,
      onConnected: () => {
        setNetPhase((ph) => (ph === 'waiting' || ph === 'joining' ? 'lobby' : ph));
        setNetMsg('¡Conectados! Elegid personaje y a luchar.');
        netRef.current?.send({ t: 'hello', char: netStateRef.current.myChar });
      },
      onDisconnected: (reason) => {
        if (netStateRef.current.netPhase !== 'off') leaveNet(reason);
      },
      onError: (reason) => setNetMsg(reason),
    });

  const createRoom = async () => {
    engineRef.current?.unlockAudio();
    setNetMsg('');
    setNetPhase('creating');
    setNetRole('host');
    netStateRef.current.netRole = 'host';
    const net = makeNet();
    netRef.current = net;
    try {
      const code = await net.host();
      setRoomCode(code);
      setNetPhase('waiting');
      setNetMsg('Dile el código al otro dispositivo o pásale el enlace.');
    } catch (e) {
      setNetPhase('off');
      setNetRole(null);
      setNetMsg(e instanceof Error ? e.message : 'No se pudo crear la sala.');
    }
  };

  const joinRoom = async () => {
    const code = normalizeRoomCode(joinCode);
    if (code.length < 4) {
      setNetMsg('Escribe el código de la sala (5 letras/números).');
      return;
    }
    engineRef.current?.unlockAudio();
    setNetMsg('');
    setNetPhase('joining');
    setNetRole('guest');
    netStateRef.current.netRole = 'guest';
    const net = makeNet();
    netRef.current = net;
    try {
      await net.join(code);
      setRoomCode(code);
      setNetPhase('lobby');
    } catch (e) {
      setNetPhase('off');
      setNetRole(null);
      setNetMsg(e instanceof Error ? e.message : 'No se pudo unir a la sala.');
    }
  };

  const pickMyChar = (cid: CharId) => {
    setMyChar(cid);
    netStateRef.current.myChar = cid;
    netRef.current?.send({ t: 'char', char: cid });
  };

  const pickNetStage = (stage: StageId) => {
    setNetStage(stage);
    netStateRef.current.netStage = stage;
    if (netStateRef.current.netRole === 'host') netRef.current?.send({ t: 'stage', stage });
  };

  const hostStartFight = () => {
    const st = netStateRef.current;
    if (st.netRole !== 'host' || !st.remoteChar) return;
    netRef.current?.send({ t: 'start', hostChar: st.myChar, guestChar: st.remoteChar, stage: st.netStage });
    startNetFight(st.myChar, st.remoteChar, st.netStage);
  };

  // Guest -> host controls; host -> guest authoritative state.
  useEffect(() => {
    if (netPhase !== 'fighting' || !netRole) return;
    const id = window.setInterval(() => {
      const engine = engineRef.current;
      const net = netRef.current;
      if (!engine || !net) return;
      if (netRole === 'guest') {
        net.send({ t: 'input', input: engine.currentInputState() });
      } else {
        const state = engine.serializeNetState();
        if (state) net.send({ t: 'state', state });
      }
    }, netRef.current?.transport === 'relay' ? (netRole === 'guest' ? 66 : 100) : netRole === 'guest' ? 33 : 50);
    return () => window.clearInterval(id);
  }, [netPhase, netRole]);

  // Navegación de menús con mando + estado (conectado, atenuar táctiles).
  useEffect(() => {
    const focusables = (root: ParentNode): HTMLButtonElement[] =>
      Array.from(root.querySelectorAll<HTMLButtonElement>('button:not([disabled])')).filter((b) => {
        if (b.closest('[data-touch-controls]')) return false;
        const r = b.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
    const setFocus = (el: HTMLElement | null) => {
      document.querySelectorAll('.pad-focus').forEach((n) => n.classList.remove('pad-focus'));
      if (el) {
        el.classList.add('pad-focus');
        el.focus({ preventScroll: true });
        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    };
    const moveFocus = (dir: 1 | -1, root: ParentNode) => {
      const list = focusables(root);
      if (!list.length) return;
      const cur = list.indexOf(document.activeElement as HTMLButtonElement);
      const next = list[(cur + dir + list.length) % list.length] || list[0];
      setFocus(next);
    };
    const id = window.setInterval(() => {
      const engine = engineRef.current;
      if (!engine) return;
      setPadConnected(engine.pad.connected);
      setPadListening(engine.pad.listening);
      if (padOpen) setDiagTick((t) => t + 1);
      setPadDimTouch(
        engine.pad.connected &&
          engine.pad.lastActivityAt > touchOverrideAt.current &&
          performance.now() - engine.pad.lastActivityAt < 6000,
      );
      const events = engine.pad.drainNav();
      const menuHeld = engine.getPadState().held.menu;
      if (menuHeld && !prevMenuHeld.current && !events.includes('start')) events.push('start');
      prevMenuHeld.current = menuHeld;
      for (const ev of events) {
        if (padOpen) {
          if (engine.pad.listening) continue;
          const panel = document.querySelector('[data-pad-panel]');
          if (ev === 'down' || ev === 'right') moveFocus(1, panel || document);
          else if (ev === 'up' || ev === 'left') moveFocus(-1, panel || document);
          else if (ev === 'confirm') {
            const active = document.activeElement as HTMLButtonElement | null;
            if (active && panel && panel.contains(active)) active.click();
            else moveFocus(1, panel || document);
          } else if (ev === 'cancel' || ev === 'start') {
            setPadOpen(false);
          }
          continue;
        }
        if (!snap) continue;
        if (snap.state === 'menu' || snap.overVisible) {
          if (ev === 'down' || ev === 'right') moveFocus(1, document);
          else if (ev === 'up' || ev === 'left') moveFocus(-1, document);
          else if (ev === 'confirm' || ev === 'start') {
            const active = document.activeElement as HTMLButtonElement | null;
            if (active && active.tagName === 'BUTTON' && !active.closest('[data-touch-controls]')) active.click();
            else moveFocus(1, document);
          } else if (ev === 'cancel' && snap.overVisible) {
            if (snap.gameMode === 'versus' && netRole) leaveNet('');
            else engine.backToMenu();
          }
        } else if (snap.state === 'fight' && ev === 'start') {
          if (snap.gameMode === 'versus' && netRole) leaveNet('');
          else engine.backToMenu();
        }
      }
    }, 70);
    return () => window.clearInterval(id);
    // leaveNet/hostStartFight usan refs y estado actual vía dependencias
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap, padOpen, netRole]);

  // Tocar la pantalla recupera los controles táctiles atenuados por el mando.
  useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType === 'touch') touchOverrideAt.current = performance.now();
    };
    window.addEventListener('pointerdown', onPointer, { passive: true });
    return () => window.removeEventListener('pointerdown', onPointer);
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

      {/* Top-right utility buttons */}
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
          {snap.state === 'fight' && snap.gameMode === 'versus' && (
            <button
              type="button"
              onClick={() => leaveNet('')}
              style={{ ...menuBtnStyle, padding: '7px 16px', fontSize: 16, opacity: 0.92, minWidth: 146, background: 'rgba(120, 30, 30, 0.92)' }}
            >
              Salir de la sala
            </button>
          )}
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
          dimmed={padDimTouch}
          onJoystick={(x, y) => engineRef.current?.setJoystick(x, y)}
          onButton={(k, pressed) => engineRef.current?.setTouchButton(k, pressed)}
        />
      )}

      {padToast && (
        <div
          style={{
            position: 'fixed',
            bottom: 18,
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(10, 20, 51, 0.92)',
            border: '2px solid #66f2a3',
            borderRadius: 14,
            color: '#eafff2',
            fontWeight: 800,
            fontSize: 'clamp(13px, 1.9vw, 17px)',
            padding: '10px 18px',
            zIndex: 65,
            textAlign: 'center',
            maxWidth: '92vw',
            pointerEvents: 'none',
          }}
        >
          {padToast}
        </div>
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
            overflowY: 'auto',
            // Menu may scroll vertically on short screens, but a double tap
            // must never zoom the page.
            touchAction: 'pan-y',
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
                onClick={() => setPadOpen(true)}
                style={{
                  ...menuBtnStyle,
                  background: 'rgba(90, 40, 140, 0.92)',
                  borderColor: '#c98cff',
                  fontSize: 'clamp(15px, 2.1vw, 22px)',
                  minWidth: 'min(250px, 85vw)',
                }}
              >
                Mando físico{padConnected ? ' ✓' : ''}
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

            {snap.gameMode === 'single' && (
              <div style={{ width: '100%', textAlign: 'center' }}>
                <div style={{ color: '#ffe666', fontWeight: 900, fontSize: 'clamp(14px, 2vw, 20px)', ...outlineText }}>
                  Escenario
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginTop: 8 }}>
                  {STAGE_ORDER.map((sid) => (
                    <button
                      key={sid}
                      type="button"
                      onClick={() => {
                        setStageSel(sid);
                        engineRef.current?.setSelectedStage(sid);
                      }}
                      style={{
                        ...menuBtnStyle,
                        fontSize: 'clamp(12px, 1.7vw, 16px)',
                        padding: '8px 14px',
                        background: stageSel === sid ? 'rgba(196, 120, 20, 0.95)' : 'rgba(26, 41, 87, 0.92)',
                        borderColor: stageSel === sid ? '#ffffff' : '#ffd940',
                      }}
                    >
                      {STAGE_NAMES[sid]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Two-device versus */}
            <div
              style={{
                width: '100%',
                background: 'rgba(8, 16, 44, 0.72)',
                border: '2px solid rgba(102, 242, 163, 0.75)',
                borderRadius: 18,
                padding: '14px 16px',
                textAlign: 'center',
              }}
            >
              <div style={{ color: '#66f2a3', fontWeight: 900, fontSize: 'clamp(16px, 2.4vw, 24px)', ...outlineText }}>
                2 dispositivos: lucha contra otra persona
              </div>
              {netPhase === 'off' && (
                <>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center', marginTop: 12 }}>
                    <button
                      type="button"
                      onClick={createRoom}
                      style={{ ...menuBtnStyle, background: 'rgba(24, 108, 64, 0.95)', borderColor: '#66f2a3', fontSize: 'clamp(15px, 2.1vw, 21px)' }}
                    >
                      Crear sala
                    </button>
                    <input
                      value={joinCode}
                      onChange={(e) => setJoinCode(normalizeRoomCode(e.target.value))}
                      placeholder="CÓDIGO"
                      autoCapitalize="characters"
                      autoCorrect="off"
                      style={{
                        width: 130,
                        borderRadius: 14,
                        border: '3px solid #ffd940',
                        padding: '10px 12px',
                        fontSize: 20,
                        fontWeight: 900,
                        textAlign: 'center',
                        letterSpacing: 3,
                        textTransform: 'uppercase',
                      }}
                    />
                    <button
                      type="button"
                      onClick={joinRoom}
                      style={{ ...menuBtnStyle, fontSize: 'clamp(15px, 2.1vw, 21px)' }}
                    >
                      Unirse
                    </button>
                  </div>
                  <div style={{ color: '#d9f7e6', fontSize: 'clamp(12px, 1.7vw, 16px)', fontWeight: 700, marginTop: 10 }}>
                    Uno crea la sala y le pasa el código al otro. Cada uno elige su personaje en su dispositivo.
                  </div>
                </>
              )}
              {(netPhase === 'creating' || netPhase === 'joining') && (
                <div style={{ color: '#fff', fontWeight: 800, marginTop: 12, fontSize: 18 }}>
                  {netPhase === 'creating' ? 'Creando sala…' : 'Uniéndote a la sala…'}
                </div>
              )}
              {(netPhase === 'waiting' || netPhase === 'lobby') && (
                <>
                  <div style={{ color: '#ffffff', fontWeight: 900, fontSize: 'clamp(20px, 3.4vw, 34px)', marginTop: 8, letterSpacing: 4 }}>
                    Sala: {roomCode}
                  </div>
                  {netRole === 'host' && (
                    <button
                      type="button"
                      onClick={() => {
                        const url = `${window.location.origin}${window.location.pathname}?sala=${roomCode}`;
                        if (navigator.share) {
                          navigator.share({ title: 'Super Papita Smash', text: `Únete a mi sala: ${roomCode}`, url }).catch(() => undefined);
                        } else if (navigator.clipboard) {
                          navigator.clipboard.writeText(url).then(
                            () => setNetMsg('Enlace copiado: pégaselo al otro dispositivo.'),
                            () => setNetMsg(url),
                          );
                        }
                      }}
                      style={{ ...menuBtnStyle, marginTop: 8, fontSize: 15, padding: '8px 16px' }}
                    >
                      Compartir enlace de la sala
                    </button>
                  )}
                  <div style={{ color: '#ffe666', fontWeight: 900, marginTop: 14, fontSize: 'clamp(14px, 2vw, 19px)' }}>
                    Tu personaje{remoteChar ? ` · Rival: ${CHAR_NAMES[remoteChar]}` : ' · esperando al otro dispositivo…'}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginTop: 8 }}>
                    {CHAR_ORDER.map((cid) => (
                      <button
                        key={cid}
                        type="button"
                        onClick={() => pickMyChar(cid)}
                        style={{
                          ...menuBtnStyle,
                          fontSize: 'clamp(13px, 1.9vw, 18px)',
                          padding: '10px 14px',
                          background: myChar === cid ? 'rgba(196, 120, 20, 0.95)' : 'rgba(26, 41, 87, 0.92)',
                          borderColor: myChar === cid ? '#ffffff' : '#ffd940',
                        }}
                      >
                        {CHAR_NAMES[cid]}
                      </button>
                    ))}
                  </div>
                  <div style={{ color: '#ffe666', fontWeight: 900, marginTop: 14, fontSize: 'clamp(14px, 2vw, 19px)' }}>
                    Escenario{netRole === 'guest' ? ' (lo elige quien creó la sala)' : ''}: {STAGE_NAMES[netStage]}
                  </div>
                  {netRole === 'host' && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginTop: 8 }}>
                      {STAGE_ORDER.map((sid) => (
                        <button
                          key={sid}
                          type="button"
                          onClick={() => pickNetStage(sid)}
                          style={{
                            ...menuBtnStyle,
                            fontSize: 'clamp(12px, 1.7vw, 16px)',
                            padding: '8px 14px',
                            background: netStage === sid ? 'rgba(196, 120, 20, 0.95)' : 'rgba(26, 41, 87, 0.92)',
                            borderColor: netStage === sid ? '#ffffff' : '#ffd940',
                          }}
                        >
                          {STAGE_NAMES[sid]}
                        </button>
                      ))}
                    </div>
                  )}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center', marginTop: 16 }}>
                    {netRole === 'host' ? (
                      <button
                        type="button"
                        disabled={!remoteChar}
                        onClick={hostStartFight}
                        style={{
                          ...menuBtnStyle,
                          background: remoteChar ? 'rgba(196, 60, 20, 0.97)' : 'rgba(60, 66, 84, 0.9)',
                          borderColor: '#ffe040',
                          fontSize: 'clamp(17px, 2.5vw, 25px)',
                          padding: '14px 30px',
                          opacity: remoteChar ? 1 : 0.65,
                        }}
                      >
                        {remoteChar ? '¡A LUCHAR!' : 'Esperando al otro…'}
                      </button>
                    ) : (
                      <div style={{ color: '#d9f7e6', fontWeight: 800, fontSize: 17, alignSelf: 'center' }}>
                        {remoteChar ? 'Esperando a que empiece la lucha…' : 'Conectando…'}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => leaveNet('')}
                      style={{ ...menuBtnStyle, background: 'rgba(120, 30, 30, 0.92)', fontSize: 16 }}
                    >
                      Salir de la sala
                    </button>
                  </div>
                </>
              )}
              {netMsg && (
                <div style={{ color: '#ffe066', fontWeight: 800, marginTop: 12, fontSize: 'clamp(13px, 1.9vw, 17px)', ...outlineText }}>
                  {netMsg}
                </div>
              )}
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
              Stick/Cruceta o WASD · Espacio salto · J golpe (mantén: smash) · K especial · Mando: A salto, X golpe, B especial
              <br />
              L escudo (con dirección: esquiva) · U / R agarre · Bola Smash = Final Smash · 3 vidas
            </div>
          </div>
        </div>
      )}


      {/* Panel de mando físico: asignación + diagnóstico */}
      {padOpen && engineRef.current && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(6, 12, 32, 0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 60,
            padding: 14,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPadOpen(false);
          }}
        >
          <div
            data-pad-panel="1"
            style={{
              width: 'min(640px, 96vw)',
              maxHeight: '94vh',
              overflowY: 'auto',
              touchAction: 'pan-y',
              background: 'rgba(10, 20, 51, 0.97)',
              border: '3px solid #c98cff',
              borderRadius: 22,
              padding: '18px 20px',
              fontFamily: 'system-ui, -apple-system, sans-serif',
              color: '#fff',
            }}
          >
            <div style={{ fontSize: 'clamp(20px, 3.4vw, 30px)', fontWeight: 900, color: '#ffe040', textAlign: 'center' }}>
              Mando físico
            </div>
            <div style={{ textAlign: 'center', fontWeight: 700, fontSize: 14, marginTop: 6, color: '#d9e6ff' }}>
              {padConnected
                ? `Mando conectado: ${engineRef.current.pad.padId.slice(0, 60)}`
                : 'Sin mando detectado. Pulsa cualquier botón del mando para que el navegador lo reconozca.'}
            </div>
            <div style={{ textAlign: 'center', fontSize: 13, marginTop: 4, color: '#b9c9ea' }}>
              Stick izquierdo o cruceta para moverte. Toca una acción y pulsa el botón o gatillo que quieras.
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 14 }}>
              {PAD_ACTIONS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  data-pad-action={a.id}
                  onClick={() => {
                    engineRef.current?.pad.startListen(a.id);
                    setPadListening(a.id);
                  }}
                  style={{
                    ...menuBtnStyle,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                    fontSize: 'clamp(14px, 2.2vw, 18px)',
                    padding: '11px 16px',
                    background: padListening === a.id ? 'rgba(196, 120, 20, 0.97)' : 'rgba(26, 41, 87, 0.92)',
                  }}
                >
                  <span>{a.label}</span>
                  <span
                    style={{
                      background: 'rgba(255,255,255,0.16)',
                      border: '1.5px solid rgba(255,255,255,0.5)',
                      borderRadius: 10,
                      padding: '4px 12px',
                      fontWeight: 900,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {padListening === a.id
                      ? 'Pulsa un botón o gatillo…'
                      : padBindingName(engineRef.current!.pad.map[a.id])}
                  </span>
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 14, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => {
                  engineRef.current?.pad.resetDefaults();
                  setPadListening(null);
                  setDiagTick((t) => t + 1);
                }}
                style={{ ...menuBtnStyle, fontSize: 15, padding: '9px 18px' }}
              >
                Asignación por defecto
              </button>
              <button
                type="button"
                onClick={() => setPadOpen(false)}
                style={{ ...menuBtnStyle, fontSize: 15, padding: '9px 18px', background: 'rgba(24, 108, 64, 0.95)', borderColor: '#66f2a3' }}
              >
                Cerrar
              </button>
            </div>
            {(() => {
              const d = engineRef.current!.pad.diagnostic();
              const chip = (label: string, v: number) => (
                <span
                  key={label}
                  style={{
                    display: 'inline-block',
                    margin: '2px 3px',
                    padding: '2px 8px',
                    borderRadius: 8,
                    fontSize: 12,
                    fontWeight: 800,
                    background: v > 0.25 ? '#ffe040' : 'rgba(255,255,255,0.12)',
                    color: v > 0.25 ? '#231a00' : '#d9e6ff',
                  }}
                >
                  {label} {v.toFixed(2)}
                </span>
              );
              return (
                <div style={{ marginTop: 16, borderTop: '1.5px solid rgba(255,255,255,0.25)', paddingTop: 12 }}>
                  <div style={{ fontWeight: 900, color: '#c98cff', fontSize: 16 }}>Diagnóstico del mando</div>
                  <div style={{ fontSize: 12.5, color: '#b9c9ea', marginTop: 4, wordBreak: 'break-word' }}>
                    {d.connected
                      ? `${d.id.slice(0, 70)} · mapping: ${d.mapping} · ${d.buttons.length} botones · ${d.axes.length} ejes`
                      : 'Sin mando detectado. Pulsa cualquier botón del mando.'}
                  </div>
                  <div style={{ marginTop: 8 }}>
                    <span style={{ fontWeight: 800, fontSize: 13 }}>Ejes: </span>
                    {d.axes.map((v, i) => chip(`A${i}`, v))}
                  </div>
                  <div style={{ marginTop: 4 }}>
                    <span style={{ fontWeight: 800, fontSize: 13 }}>Botones: </span>
                    {d.buttons.map((v, i) => chip(`B${i}`, v))}
                  </div>
                  <div style={{ fontSize: 12.5, color: '#b9c9ea', marginTop: 8 }}>
                    Última tecla recibida: {d.lastKey || 'ninguna'}
                  </div>
                  <div style={{ fontSize: 12.5, color: '#8fa5cc', marginTop: 4 }}>
                    Aprieta LT y RT: el número que se ponga amarillo es tu gatillo. Si ninguno cambia, revisa el modo de mando de la consola.
                  </div>
                </div>
              );
            })()}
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
              onClick={() => {
                if (snap.gameMode === 'versus' && netRole) {
                  if (netRole === 'host') hostStartFight();
                  else {
                    netRef.current?.send({ t: 'rematch' });
                    setNetMsg('Revancha pedida…');
                  }
                } else {
                  engineRef.current?.onOverPrimary();
                }
              }}
              style={{ ...menuBtnStyle, fontSize: 'clamp(18px, 2.6vw, 30px)', minWidth: 260, padding: '16px 28px' }}
            >
              {snap.overPrimaryText}
            </button>
            <button
              type="button"
              onClick={() => {
                if (snap.gameMode === 'versus' && netRole) leaveNet('');
                else engineRef.current?.backToMenu();
              }}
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
