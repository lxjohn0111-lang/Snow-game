// Co-op networking (up to 4 players). Host-relayed star topology.
// Transports: PeerJS (WebRTC data channels, used on CrazyGames) and BroadcastChannel (same-browser testing: ?net=bc).
import Peer from 'peerjs';

const PREFIX = 'coldcasecrew-v1-';
export const MAX_PLAYERS = 4;

export class Net {
  constructor() {
    this.mode = 'off'; this.id = null; this.roomId = null;
    this.conns = new Map(); // host: peerId -> conn ; client: 'host' -> conn
    this.handlers = {};
    this.peer = null; this.bc = null;
    this.status = '';
  }
  on(type, fn) { this.handlers[type] = fn; }
  emit(type, data, from) { const h = this.handlers[type]; if (h) h(data, from); }
  get active() { return this.mode !== 'off'; }
  get isHost() { return this.mode === 'host'; }
  get isClient() { return this.mode === 'client'; }
  get count() { return this.mode === 'host' ? this.conns.size + 1 : this.mode === 'client' ? 2 : 1; }

  useBC() { return /[?&]net=bc/.test(location.search); }

  host(roomId) {
    this.roomId = roomId;
    return new Promise((resolve, reject) => {
      if (this.useBC()) {
        this.mode = 'host'; this.id = 'host';
        this.bc = new BroadcastChannel(PREFIX + roomId);
        this.bc.onmessage = (e) => {
          const { to, from, msg } = e.data; if (to !== 'host') return;
          if (msg.t === 'hello' && !this.conns.has(from)) {
            if (this.conns.size >= MAX_PLAYERS - 1) { this.bc.postMessage({ to: from, from: 'host', msg: { t: 'full' } }); return; }
            this.conns.set(from, { send: (m) => this.bc.postMessage({ to: from, from: 'host', msg: m }) });
          }
          if (msg.t === 'bye') { this.conns.delete(from); this.emit('leave', { id: from }); return; }
          this.emit('msg', msg, from);
        };
        resolve(roomId); return;
      }
      let done = false;
      this.peer = new Peer(PREFIX + roomId, { debug: 0 });
      this.peer.on('open', (id) => { done = true; this.mode = 'host'; this.id = 'host'; resolve(roomId); });
      this.peer.on('error', (err) => { console.warn('[net] host error', err); this.status = String(err.type || err); if (!done) reject(err); });
      this.peer.on('disconnected', () => { try { this.peer.reconnect(); } catch (e) { } });
      this.peer.on('connection', (conn) => {
        conn.on('open', () => {
          if (this.conns.size >= MAX_PLAYERS - 1) { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 500); return; }
          const pid = conn.peer;
          this.conns.set(pid, conn);
          conn.on('data', (msg) => this.emit('msg', msg, pid));
          conn.on('close', () => { this.conns.delete(pid); this.emit('leave', { id: pid }); });
          conn.on('error', () => { this.conns.delete(pid); this.emit('leave', { id: pid }); });
        });
      });
      setTimeout(() => { if (!done) reject(new Error('timeout')); }, 12000);
    });
  }
  join(roomId) {
    this.roomId = roomId;
    return new Promise((resolve, reject) => {
      if (this.useBC()) {
        this.mode = 'client'; this.id = 'c' + Math.random().toString(36).slice(2, 8);
        this.bc = new BroadcastChannel(PREFIX + roomId);
        const send = (m) => this.bc.postMessage({ to: 'host', from: this.id, msg: m });
        this.conns.set('host', { send });
        this.bc.onmessage = (e) => { const { to, msg } = e.data; if (to !== this.id && to !== '*') return; if (msg.t === 'full') { reject(new Error('full')); return; } this.emit('msg', msg, 'host'); };
        addEventListener('beforeunload', () => send({ t: 'bye' }));
        resolve(); return;
      }
      let done = false;
      this.peer = new Peer(undefined, { debug: 0 });
      this.peer.on('error', (err) => { console.warn('[net] join error', err); this.status = String(err.type || err); if (!done) reject(err); });
      this.peer.on('open', (myId) => {
        this.id = myId;
        const conn = this.peer.connect(PREFIX + roomId, { reliable: true });
        conn.on('open', () => { done = true; this.mode = 'client'; this.conns.set('host', conn); resolve(); });
        conn.on('data', (msg) => { if (msg && msg.t === 'full') { reject(new Error('full')); return; } this.emit('msg', msg, 'host'); });
        conn.on('close', () => { this.conns.delete('host'); this.emit('hostLost', {}); });
        conn.on('error', (e) => { if (!done) reject(e); });
      });
      setTimeout(() => { if (!done) reject(new Error('timeout')); }, 15000);
    });
  }
  // host: send to one peer, or broadcast (except one); client: always to host
  send(msg, to = null, except = null) {
    if (this.mode === 'client') { const c = this.conns.get('host'); if (c) try { c.send(msg); } catch (e) { } return; }
    if (this.mode !== 'host') return;
    if (to) { const c = this.conns.get(to); if (c) try { c.send(msg); } catch (e) { } return; }
    for (const [id, c] of this.conns) if (id !== except) try { c.send(msg); } catch (e) { }
  }
  close() {
    try { if (this.mode === 'client') this.send({ t: 'bye' }); } catch (e) { }
    for (const c of this.conns.values()) try { c.close && c.close(); } catch (e) { }
    this.conns.clear();
    try { this.peer && this.peer.destroy(); } catch (e) { }
    try { this.bc && this.bc.close(); } catch (e) { }
    this.peer = null; this.bc = null; this.mode = 'off';
  }
}
export function newRoomId() { return Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 5); }
