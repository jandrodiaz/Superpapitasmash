// Mando físico (Gamepad API) con asignación configurable, mismo patrón que
// Superpapita Mansion: en consolas Android los gatillos analógicos a veces
// no llegan como buttons[6]/[7], sino como ejes extra (axes[4]/[5] tipo
// Xbox/Android con reposo -1 o 0, o axes[2]/[5] tipo PlayStation sin mapping
// estándar) o como teclas Android. Se cubren todas las variantes y la
// asignación puede capturar botón, eje-gatillo o tecla.

export type PadActionId = 'jump' | 'attack' | 'special' | 'shield' | 'grab' | 'menu';
export type PadBinding = number | string; // botón | 'ax5:-1.00:+1' | 'key:F10'

export interface PadActionDef {
  id: PadActionId;
  label: string;
  def: number;
}

export const PAD_ACTIONS: PadActionDef[] = [
  { id: 'jump', label: 'Saltar', def: 0 },
  { id: 'attack', label: 'Golpe (mantén: smash)', def: 2 },
  { id: 'special', label: 'Especial', def: 1 },
  { id: 'shield', label: 'Escudo / esquiva', def: 4 },
  { id: 'grab', label: 'Agarre', def: 3 },
  { id: 'menu', label: 'Menú / salir', def: 9 },
];

export const PAD_BTN_NAMES = [
  'A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Select', 'Start',
  'L3 (stick izq.)', 'R3 (stick der.)', 'Cruceta ↑', 'Cruceta ↓',
  'Cruceta ←', 'Cruceta →', 'Botón 16', 'Botón 17',
];

export function padBtnName(i: number): string {
  return PAD_BTN_NAMES[i] || `Botón ${i}`;
}

export function padBindingName(v: PadBinding): string {
  if (typeof v === 'number') return v >= 0 ? padBtnName(v) : 'Sin botón';
  if (v.startsWith('ax')) return `Eje ${v.slice(2).split(':')[0]} (gatillo)`;
  if (v.startsWith('key:')) return `Tecla ${v.slice(4)}`;
  return 'Sin botón';
}

export type PadNavEvent = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'cancel' | 'start';

export interface PadState {
  connected: boolean;
  id: string;
  mapping: string;
  moveX: number;
  moveY: number;
  held: Record<PadActionId, boolean>;
  anyActivity: boolean;
}

export interface PadDiagnostic {
  connected: boolean;
  id: string;
  mapping: string;
  axes: number[];
  buttons: number[];
  lastKey: string;
}

const STORAGE_KEY = 'sps_padmap';
const PRESS_ON = 0.25;
const PRESS_OFF = 0.15;

function dead(v: number, dz: number): number {
  return Math.abs(v) < dz ? 0 : (v - Math.sign(v) * dz) / (1 - dz);
}

export class PadManager {
  public map: Record<PadActionId, PadBinding>;
  public listening: PadActionId | null = null;
  public lastActivityAt = 0;
  public connected = false;
  public padId = '';

  private index: number | null = null;
  private prevBtns: boolean[] = [];
  private prevHeld: Record<PadActionId, boolean> = {
    jump: false, attack: false, special: false, shield: false, grab: false, menu: false,
  };
  private axisMode: Record<number, 'bipolar' | 'uni'> = {};
  private layout: 'ps' | 'std' | null = null;
  private keysDown = new Set<string>();
  private lastKey = '';
  private listenWait: boolean[] = [];
  private listenAxes: number[] = [];
  private navQueue: PadNavEvent[] = [];
  private navPrev = { up: false, down: false, left: false, right: false, confirm: false, cancel: false, start: false };
  private lastVals: number[] = [];
  private lastAxes: number[] = [];
  private mapping = '';
  private disposed = false;
  private onStatus: ((connected: boolean, id: string) => void) | null = null;
  private timer: number | null = null;
  /** Última lectura del mando, actualizada a 60 Hz aunque el render vaya lento. */
  public state: PadState = {
    connected: false, id: '', mapping: '', moveX: 0, moveY: 0,
    held: { jump: false, attack: false, special: false, shield: false, grab: false, menu: false },
    anyActivity: false,
  };

  constructor() {
    this.map = {} as Record<PadActionId, PadBinding>;
    PAD_ACTIONS.forEach((a) => { this.map[a.id] = a.def; });
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') as Record<string, unknown> | null;
      if (saved) {
        PAD_ACTIONS.forEach((a) => {
          const v = saved[a.id];
          if (typeof v === 'number' && Number.isInteger(v) && v >= -1 && v < 24) this.map[a.id] = v;
          else if (typeof v === 'string' && (/^ax\d+:-?[\d.]+:[+-]1$/.test(v) || /^key:.{1,24}$/.test(v))) this.map[a.id] = v;
        });
      }
    } catch {
      // almacenamiento no disponible: asignación por defecto
    }
    window.addEventListener('gamepadconnected', this.handleConnected);
    window.addEventListener('gamepaddisconnected', this.handleDisconnected);
    window.addEventListener('keydown', this.handleKeyDown, true);
    window.addEventListener('keyup', this.handleKeyUp, true);
    window.addEventListener('blur', this.handleBlur);
    // Sondeo propio a 60 Hz: si el render baja de fps en la consola, los
    // toques cortos de botón no se pierden entre frame y frame.
    this.timer = window.setInterval(() => {
      this.state = this.poll();
    }, 16);
  }

  public setStatusListener(cb: ((connected: boolean, id: string) => void) | null): void {
    this.onStatus = cb;
  }

  public dispose(): void {
    this.disposed = true;
    if (this.timer !== null) window.clearInterval(this.timer);
    window.removeEventListener('gamepadconnected', this.handleConnected);
    window.removeEventListener('gamepaddisconnected', this.handleDisconnected);
    window.removeEventListener('keydown', this.handleKeyDown, true);
    window.removeEventListener('keyup', this.handleKeyUp, true);
    window.removeEventListener('blur', this.handleBlur);
  }

  private handleConnected = (e: GamepadEvent): void => {
    this.index = e.gamepad.index;
    this.connected = true;
    this.padId = e.gamepad.id;
    this.prevBtns = [];
    this.axisMode = {};
    this.layout = null;
    this.lastActivityAt = performance.now();
    this.onStatus?.(true, e.gamepad.id);
  };

  private handleDisconnected = (e: GamepadEvent): void => {
    if (this.index !== e.gamepad.index) return;
    this.index = null;
    this.connected = false;
    this.padId = '';
    this.prevBtns = [];
    this.axisMode = {};
    this.layout = null;
    this.onStatus?.(false, '');
  };

  private handleBlur = (): void => {
    this.keysDown.clear();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code || e.key;
    if (code) this.keysDown.add(code);
    this.lastKey = `${e.key || ''} (${code})`;
    if (this.listening) {
      if (e.key === 'Escape') {
        this.listening = null;
        return;
      }
      // La tecla que llegue queda asignada: así un gatillo que la consola
      // manda como tecla Android también se puede asignar apretándolo.
      if (code && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        this.assign(this.listening, `key:${code}`);
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    const code = e.code || e.key;
    if (code) this.keysDown.delete(code);
  };

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.map));
    } catch {
      // sin almacenamiento: la asignación vive solo esta sesión
    }
  }

  public resetDefaults(): void {
    PAD_ACTIONS.forEach((a) => { this.map[a.id] = a.def; });
    this.listening = null;
    this.save();
  }

  public assign(action: PadActionId, val: PadBinding): void {
    PAD_ACTIONS.forEach((a) => {
      if (a.id !== action && this.map[a.id] === val) this.map[a.id] = -1;
    });
    this.map[action] = val;
    this.listening = null;
    this.save();
    this.lastActivityAt = performance.now();
  }

  public startListen(action: PadActionId): void {
    this.listening = action;
    const gp = this.currentPad();
    this.listenWait = gp ? this.values(gp).map((v) => v > PRESS_ON) : [];
    this.listenAxes = gp ? Array.from(gp.axes || []) : [];
  }

  public cancelListen(): void {
    this.listening = null;
  }

  private currentPad(): Gamepad | null {
    if (!navigator.getGamepads) return null;
    let gp = this.index !== null ? navigator.getGamepads()[this.index] : null;
    if (!gp || !gp.connected) {
      gp = null;
      const all = navigator.getGamepads();
      for (let i = 0; i < all.length; i++) {
        if (all[i] && all[i]!.connected) {
          gp = all[i];
          if (this.index !== i) {
            this.index = i;
            this.prevBtns = [];
            this.axisMode = {};
            this.layout = null;
          }
          break;
        }
      }
      if (!gp) {
        if (this.connected) {
          this.connected = false;
          this.padId = '';
          this.onStatus?.(false, '');
        }
        this.index = null;
        return null;
      }
    }
    if (!this.connected) {
      this.connected = true;
      this.padId = gp.id;
      this.onStatus?.(true, gp.id);
    }
    this.mapping = gp.mapping || '';
    return gp;
  }

  private axisAmt(ax: number, v: number): number {
    if (this.axisMode[ax] === undefined) this.axisMode[ax] = v < -0.5 ? 'bipolar' : 'uni';
    return this.axisMode[ax] === 'bipolar' ? (v + 1) / 2 : Math.max(0, v);
  }

  /** Valores analógicos 0..1 por botón, con los gatillos-eje fusionados en LT/RT. */
  public values(gp: Gamepad): number[] {
    const vals = gp.buttons.map((b) => Math.max(b.value || 0, b.pressed ? 1 : 0));
    while (vals.length < 8) vals.push(0);
    const ax = gp.axes || [];
    const fuse = (a: number, btn: number) => {
      if (typeof ax[a] !== 'number') return;
      const amt = this.axisAmt(a, ax[a]);
      if (amt > vals[btn]) vals[btn] = amt;
    };
    // Layout fijado al conectar: si se detectara en cada frame, al apretar
    // RT el eje 5 ya no reposa a -1 y se perdería el layout PlayStation.
    if (this.layout === null) this.layout = ax.length > 5 && ax[2] < -0.5 ? 'ps' : 'std';
    if (this.layout === 'ps') {
      fuse(2, 6);
      fuse(5, 7);
    } else {
      fuse(4, 6);
      fuse(5, 7);
    }
    return vals;
  }

  private actionAmt(action: PadActionId, gp: Gamepad | null, vals: number[]): number {
    const m = this.map[action];
    if (typeof m === 'number') return m >= 0 ? vals[m] || 0 : 0;
    if (m.startsWith('ax')) {
      const p = m.slice(2).split(':');
      const idx = +p[0];
      const rest = +p[1];
      const dir = +p[2];
      const v = gp && gp.axes ? gp.axes[idx] : undefined;
      if (typeof v !== 'number') return 0;
      const amt = dir > 0 ? (v - rest) / Math.max(0.2, 1 - rest) : (rest - v) / Math.max(0.2, rest + 1);
      return Math.max(0, Math.min(1, amt));
    }
    if (m.startsWith('key:')) return this.keysDown.has(m.slice(4)) ? 1 : 0;
    return 0;
  }

  public diagnostic(): PadDiagnostic {
    const gp = this.currentPad();
    return {
      connected: !!gp,
      id: gp ? gp.id : '',
      mapping: gp ? gp.mapping || 'sin mapping' : '',
      axes: gp ? Array.from(gp.axes || []) : this.lastAxes,
      buttons: gp ? this.values(gp) : this.lastVals,
      lastKey: this.lastKey,
    };
  }

  public drainNav(): PadNavEvent[] {
    const out = this.navQueue;
    this.navQueue = [];
    return out;
  }

  /** Lee el mando una vez por frame. Devuelve movimiento y acciones mantenidas. */
  public poll(): PadState {
    const held: Record<PadActionId, boolean> = {
      jump: false, attack: false, special: false, shield: false, grab: false, menu: false,
    };
    if (this.disposed) {
      return { connected: false, id: '', mapping: '', moveX: 0, moveY: 0, held, anyActivity: false };
    }
    const gp = this.currentPad();
    const vals = gp ? this.values(gp) : [];
    this.lastVals = vals;
    this.lastAxes = gp ? Array.from(gp.axes || []) : [];
    // Umbral bajo con histéresis: el gatillo cuenta apretado a media presión.
    const btns = vals.map((v, i) => v > (this.prevBtns[i] ? PRESS_OFF : PRESS_ON));
    PAD_ACTIONS.forEach((a) => {
      held[a.id] = this.actionAmt(a.id, gp, vals) > (this.prevHeld[a.id] ? PRESS_OFF : PRESS_ON);
    });

    // Captura de asignación: botón recién pulsado o eje-gatillo que se mueve.
    if (this.listening && gp) {
      let assigned = false;
      for (let i = 0; i < btns.length && !assigned; i++) {
        if (this.listenWait[i] && !btns[i]) this.listenWait[i] = false;
        else if (btns[i] && !this.listenWait[i] && !this.prevBtns[i]) {
          this.assign(this.listening, i);
          assigned = true;
        }
      }
      if (!assigned) {
        let bestAx = -1;
        let bestCh = 0.45;
        (gp.axes || []).forEach((v, i) => {
          if (i < 2 || typeof v !== 'number') return;
          const rest = this.listenAxes[i];
          if (typeof rest !== 'number') return;
          if (i < 4 && rest > -0.5) return; // ejes 2/3 solo si reposan como gatillo
          const ch = Math.abs(v - rest);
          if (ch > bestCh) {
            bestCh = ch;
            bestAx = i;
          }
        });
        if (bestAx >= 0) {
          const rest = this.listenAxes[bestAx];
          const dir = (gp.axes[bestAx] || 0) > rest ? 1 : -1;
          this.assign(this.listening, `ax${bestAx}:${rest.toFixed(2)}:${dir > 0 ? '+1' : '-1'}`);
        }
      }
    }

    // Movimiento: stick izquierdo + cruceta.
    let mx = 0;
    let my = 0;
    if (gp) {
      mx = dead(gp.axes[0] || 0, 0.18);
      my = dead(gp.axes[1] || 0, 0.18);
      if (btns[14]) mx -= 1;
      if (btns[15]) mx += 1;
      if (btns[12]) my -= 1;
      if (btns[13]) my += 1;
      const len = Math.hypot(mx, my);
      if (len > 1) {
        mx /= len;
        my /= len;
      }
    }

    // Navegación de menús: cruceta/stick + A confirma, B cancela, Start.
    const navNow = {
      up: !!btns[12] || my < -0.6,
      down: !!btns[13] || my > 0.6,
      left: !!btns[14] || mx < -0.6,
      right: !!btns[15] || mx > 0.6,
      confirm: !!btns[0],
      cancel: !!btns[1],
      start: !!btns[9],
    };
    (Object.keys(navNow) as PadNavEvent[]).forEach((k) => {
      if (navNow[k] && !this.navPrev[k]) this.navQueue.push(k);
    });
    this.navPrev = navNow;

    const anyActivity =
      btns.some(Boolean) ||
      Math.abs(mx) > 0.05 ||
      Math.abs(my) > 0.05 ||
      Object.values(held).some(Boolean);
    if (anyActivity) this.lastActivityAt = performance.now();

    this.prevBtns = btns;
    this.prevHeld = held;
    return {
      connected: !!gp,
      id: gp ? gp.id : '',
      mapping: gp ? gp.mapping || '' : '',
      moveX: mx,
      moveY: my,
      held,
      anyActivity,
    };
  }
}
