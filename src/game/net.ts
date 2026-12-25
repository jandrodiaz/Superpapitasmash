import Peer, { type DataConnection } from 'peerjs';
import mqtt, { type MqttClient } from 'mqtt';
import type { CharId, StageId } from './types';
import type { NetInputState, NetMatchState } from './engine';

/**
 * Two-device versus with no accounts and no keys.
 *
 * Primary transport: WebRTC data channel (PeerJS public broker only for
 * signalling; game traffic goes peer-to-peer, lowest latency).
 * Fallback transport: MQTT over WebSocket through a free public broker,
 * used automatically when WebRTC cannot connect (restrictive NATs etc.).
 * Either way the host creates a room with a short code and the guest types
 * that code on the other device. Host is authoritative: guest sends its
 * controls, host sends match state.
 */

export type NetMessage =
  | { t: 'hello'; char: CharId }
  | { t: 'char'; char: CharId }
  | { t: 'stage'; stage: StageId }
  | { t: 'start'; hostChar: CharId; guestChar: CharId; stage: StageId }
  | { t: 'input'; input: NetInputState }
  | { t: 'state'; state: NetMatchState }
  | { t: 'rematch' }
  | { t: 'bye' };

type WireMessage = NetMessage | { t: 'ping' };

export interface NetHandlers {
  onMessage: (msg: NetMessage) => void;
  onConnected: () => void;
  onDisconnected: (reason: string) => void;
  onError: (reason: string) => void;
}

const ID_PREFIX = 'superpapita-smash-sala-';
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no confusable chars
const WEBRTC_TIMEOUT_MS = 9000;

export function makeRoomCode(): string {
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

/**
 * Optional custom brokers via URL, handy on a home network:
 * ?peerhost=192.168.1.50&peerport=9000  (local PeerServer)
 * ?mqtturl=ws://192.168.1.50:8888       (local MQTT-over-WebSocket broker)
 * ?relay=1                              (skip WebRTC, use MQTT relay)
 */
function peerOptions(): {
  host?: string;
  port?: number;
  path?: string;
  secure?: boolean;
  debug: number;
  config?: RTCConfiguration;
} {
  try {
    const q = new URLSearchParams(window.location.search);
    const host = q.get('peerhost');
    if (host) {
      return {
        host,
        port: Number(q.get('peerport') || 9000),
        path: q.get('peerpath') || '/',
        secure: q.get('peersecure') === '1',
        debug: 0,
        // Home-network broker: direct host candidates, no STUN needed.
        config: { iceServers: [] },
      };
    }
  } catch {
    // fall through to public broker
  }
  return { debug: 0 };
}

function mqttUrl(): string {
  try {
    const q = new URLSearchParams(window.location.search);
    const custom = q.get('mqtturl');
    if (custom) return custom;
  } catch {
    // ignore
  }
  return 'wss://test.mosquitto.org:8081/mqtt';
}

function forceRelay(): boolean {
  try {
    return new URLSearchParams(window.location.search).get('relay') === '1';
  } catch {
    return false;
  }
}

export class NetSession {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private mqttClient: MqttClient | null = null;
  private handlers: NetHandlers;
  private connectedFired = false;
  private lastSeenMs = 0;
  private heartbeatId = 0;
  private watchdogId = 0;
  public role: 'host' | 'guest' | null = null;
  public code = '';
  public transport: 'webrtc' | 'relay' | null = null;

  constructor(handlers: NetHandlers) {
    this.handlers = handlers;
  }

  private fireConnected(): void {
    if (this.connectedFired) return;
    this.connectedFired = true;
    this.lastSeenMs = Date.now();
    this.handlers.onConnected();
  }

  private deliver(msg: WireMessage): void {
    this.lastSeenMs = Date.now();
    if (msg.t === 'ping') return;
    if (this.transport === 'relay' && this.role === 'host' && !this.connectedFired) {
      this.fireConnected();
    }
    this.handlers.onMessage(msg);
  }

  // ------------------------------------------------------------- WebRTC --
  private wireWebRtc(conn: DataConnection): void {
    this.conn = conn;
    conn.on('open', () => this.fireConnected());
    conn.on('data', (data) => {
      const msg = data as WireMessage;
      if (msg && typeof msg === 'object' && 't' in msg) this.deliver(msg);
    });
    conn.on('close', () => {
      if (this.transport === 'webrtc') {
        this.handlers.onDisconnected('El otro dispositivo se ha desconectado.');
      }
    });
    conn.on('error', () => {
      if (this.transport === 'webrtc') {
        this.handlers.onDisconnected('Se cortó la conexión con el otro dispositivo.');
      }
    });
  }

  private hostWebRtc(): Promise<string> {
    return new Promise((resolve, reject) => {
      const peer = new Peer(ID_PREFIX + this.code, peerOptions());
      this.peer = peer;
      const timer = window.setTimeout(
        () => reject(new Error('webrtc-timeout')),
        WEBRTC_TIMEOUT_MS,
      );
      peer.on('open', () => {
        window.clearTimeout(timer);
        resolve(this.code);
      });
      peer.on('connection', (conn) => {
        if (this.conn && this.conn.open) {
          conn.close(); // room already has two players
          return;
        }
        this.transport = 'webrtc';
        this.wireWebRtc(conn);
        // If the data channel never opens, fall back to the relay so the
        // guest (who also falls back) can still reach us.
        window.setTimeout(() => {
          if (!this.connectedFired && this.transport === 'webrtc') {
            this.startRelay().catch(() => undefined);
          }
        }, WEBRTC_TIMEOUT_MS);
      });
      peer.on('error', (err) => {
        window.clearTimeout(timer);
        reject(new Error(err.type));
      });
      peer.on('disconnected', () => {
        try {
          peer.reconnect();
        } catch {
          // ignore
        }
      });
    });
  }

  private joinWebRtc(): Promise<void> {
    return new Promise((resolve, reject) => {
      const peer = new Peer(peerOptions());
      this.peer = peer;
      const timer = window.setTimeout(
        () => reject(new Error('webrtc-timeout')),
        WEBRTC_TIMEOUT_MS,
      );
      peer.on('open', () => {
        const conn = peer.connect(ID_PREFIX + this.code, { reliable: true });
        this.transport = 'webrtc';
        this.wireWebRtc(conn);
        conn.on('open', () => {
          window.clearTimeout(timer);
          resolve();
        });
      });
      peer.on('error', (err) => {
        window.clearTimeout(timer);
        reject(new Error(err.type));
      });
      peer.on('disconnected', () => {
        try {
          peer.reconnect();
        } catch {
          // ignore
        }
      });
    });
  }

  // ---------------------------------------------------------- MQTT relay --
  private relayTopics(): { mine: string; theirs: string } {
    const base = `superpapita-smash/${this.code}`;
    return this.role === 'host'
      ? { mine: `${base}/to-host`, theirs: `${base}/to-guest` }
      : { mine: `${base}/to-guest`, theirs: `${base}/to-host` };
  }

  private startRelay(): Promise<void> {
    if (this.mqttClient) return Promise.resolve();
    this.transport = 'relay';
    const { mine } = this.relayTopics();
    return new Promise((resolve, reject) => {
      const client = mqtt.connect(mqttUrl(), {
        clientId: `sps-${this.role}-${Math.random().toString(36).slice(2, 10)}`,
        connectTimeout: 12000,
        reconnectPeriod: 3000,
        clean: true,
      });
      this.mqttClient = client;
      const timer = window.setTimeout(
        () => reject(new Error('relay-timeout')),
        15000,
      );
      client.on('connect', () => {
        client.subscribe(mine, { qos: 0 }, (err) => {
          window.clearTimeout(timer);
          if (err) reject(err);
          else resolve();
        });
      });
      client.on('message', (_topic, payload) => {
        try {
          const msg = JSON.parse(payload.toString()) as WireMessage;
          if (msg && typeof msg === 'object' && 't' in msg) this.deliver(msg);
        } catch {
          // ignore malformed relay traffic
        }
      });
      client.on('error', () => {
        window.clearTimeout(timer);
        reject(new Error('relay-error'));
      });
      // Presence heartbeat + watchdog (relay has no close event per peer).
      this.heartbeatId = window.setInterval(() => this.sendRaw({ t: 'ping' }), 3000);
      this.watchdogId = window.setInterval(() => {
        if (
          this.connectedFired &&
          this.transport === 'relay' &&
          Date.now() - this.lastSeenMs > 12000
        ) {
          this.handlers.onDisconnected('El otro dispositivo se ha desconectado.');
        }
      }, 3000);
    });
  }

  // -------------------------------------------------------------- public --
  /** Create a room; resolves with the short code to share. */
  public async host(): Promise<string> {
    this.destroy();
    this.role = 'host';
    this.code = makeRoomCode();
    if (!forceRelay()) {
      try {
        return await this.hostWebRtc();
      } catch (e) {
        if (e instanceof Error && e.message === 'unavailable-id') {
          return this.host(); // code collision: fresh code
        }
        // fall through to relay
      }
    }
    await this.startRelay();
    return this.code;
  }

  /** Join a room by its short code. */
  public async join(code: string): Promise<void> {
    this.destroy();
    this.role = 'guest';
    this.code = normalizeRoomCode(code);
    if (!forceRelay()) {
      try {
        await this.joinWebRtc();
        return;
      } catch {
        // fall through to relay (host falls back too when we never arrive)
      }
    }
    await this.startRelay();
    this.fireConnected(); // App sends hello; host answers with its character
  }

  private sendRaw(msg: WireMessage): void {
    if (this.transport === 'relay' && this.mqttClient?.connected) {
      const { theirs } = this.relayTopics();
      this.mqttClient.publish(theirs, JSON.stringify(msg), { qos: 0 });
    } else if (this.conn && this.conn.open) {
      try {
        this.conn.send(msg);
      } catch {
        // channel closing; close handler will report it
      }
    }
  }

  public send(msg: NetMessage): void {
    this.sendRaw(msg);
  }

  public get connected(): boolean {
    return this.connectedFired;
  }

  public destroy(): void {
    window.clearInterval(this.heartbeatId);
    window.clearInterval(this.watchdogId);
    try {
      this.conn?.close();
    } catch {
      // ignore
    }
    try {
      this.peer?.destroy();
    } catch {
      // ignore
    }
    try {
      this.mqttClient?.end(true);
    } catch {
      // ignore
    }
    this.conn = null;
    this.peer = null;
    this.mqttClient = null;
    this.role = null;
    this.code = '';
    this.transport = null;
    this.connectedFired = false;
  }
}
