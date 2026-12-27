/* ------------------------------------------------------------------ */
/*  Online play with a short room code.                                */
/*                                                                     */
/*  WebRTC data channels (through the free PeerJS broker) connect the  */
/*  browsers directly, so no game server is needed. The host owns the  */
/*  room: its peer ID is derived from the code, guests dial that ID.   */
/*  Five guests can join one room (six racers in total).               */
/* ------------------------------------------------------------------ */

import Peer from 'peerjs';

const PREFIX = 'midnight-mile-3d-';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LEN = 5;
const MAX_GUESTS = 5;
const SEND_INTERVAL = 0.1; // 10 network updates per second
const JOIN_TIMEOUT_MS = 9000;

function makeCode() {
  const buf = new Uint32Array(CODE_LEN);
  if (globalThis.crypto && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < CODE_LEN; i++) buf[i] = Math.floor(Math.random() * 1e9);
  }
  let out = '';
  for (let i = 0; i < CODE_LEN; i++) out += ALPHABET[buf[i] % ALPHABET.length];
  return out;
}

export function cleanCode(input) {
  const c = String(input || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c;
}

function validCode(c) {
  if (c.length !== CODE_LEN) return false;
  for (const ch of c) if (!ALPHABET.includes(ch)) return false;
  return true;
}

function cleanName(name) {
  const n = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 12).toUpperCase();
  return n || 'RACER';
}

function cleanId(v) {
  return String(v || '').replace(/[^a-z0-9-]/gi, '').slice(0, 24) || 'falco';
}

function safeSend(conn, msg) {
  if (!conn) return;
  try {
    if (conn.open) conn.send(msg);
  } catch {
    /* a closing connection is cleaned up by its close handler */
  }
}

function friendlyError(err) {
  const type = err && err.type;
  if (type === 'browser-incompatible') return 'This browser does not support WebRTC.';
  if (type === 'network' || type === 'server-error' || type === 'socket-error') {
    return 'Cannot reach the online server. Check your internet and try again.';
  }
  if (type === 'peer-unavailable') return 'Room not found. Check the code.';
  if (type === 'unavailable-id') return 'Room code is already in use. Try again.';
  return 'Online connection failed. Try again.';
}

/**
 * handlers = {
 *   onStatus({ state, message, code }),
 *   onLobby(players, { role, code }),
 *   onStart(),
 *   onRoomClosed(reason)   // 'self' | 'host' | 'none'
 * }
 */
export function createMultiplayer(handlers = {}) {
  let peer = null;
  let role = 'offline'; // 'offline' | 'host' | 'guest'
  let roomCode = '';
  let ownPeerId = '';
  let selfInfo = null; // { name, car, paint }
  let hostConn = null; // guest -> host connection
  let hostState = null; // host's own latest state
  let snapshot = []; // guest: latest player list from the host
  const guests = new Map(); // peerId -> { conn, info, st }
  let sendAcc = 0;
  let joinTimer = 0;

  function roster() {
    const list = [{ id: 'host', name: selfInfo ? selfInfo.name : 'HOST', car: selfInfo ? selfInfo.car : 'falco', paint: selfInfo ? selfInfo.paint : 'lava' }];
    for (const [id, g] of guests) {
      if (g.info) list.push({ id, name: g.info.name, car: g.info.car, paint: g.info.paint });
    }
    return list;
  }

  function hostSnapshot() {
    const snap = [];
    if (hostState) {
      snap.push({ id: 'host', name: selfInfo.name, car: selfInfo.car, paint: selfInfo.paint, ...hostState });
    }
    for (const [id, g] of guests) {
      if (!g.info) continue;
      const st = g.st || { s: 0, lat: 0, sp: 0, lap: 0, fin: false, ft: null, prog: 0 };
      snap.push({ id, name: g.info.name, car: g.info.car, paint: g.info.paint, ...st });
    }
    return snap;
  }

  function broadcastLobby() {
    if (role !== 'host') return;
    const players = roster();
    for (const g of guests.values()) {
      safeSend(g.conn, { t: 'lobby', code: roomCode, players });
    }
    if (handlers.onLobby) handlers.onLobby(players, { role, code: roomCode });
  }

  function stop() {
    clearTimeout(joinTimer);
    joinTimer = 0;
    if (hostConn) {
      try {
        hostConn.close();
      } catch {
        /* already closed */
      }
      hostConn = null;
    }
    for (const g of guests.values()) {
      try {
        g.conn.close();
      } catch {
        /* already closed */
      }
    }
    guests.clear();
    const p = peer;
    peer = null;
    if (p) {
      try {
        p.destroy();
      } catch {
        /* already destroyed */
      }
    }
    role = 'offline';
    roomCode = '';
    ownPeerId = '';
    hostState = null;
    snapshot = [];
    sendAcc = 0;
  }

  function setupGuestConn(conn) {
    conn.on('open', () => {
      if (role !== 'host') return;
      if (!guests.has(conn.peer)) guests.set(conn.peer, { conn, info: null, st: null });
    });

    conn.on('data', (msg) => {
      if (role !== 'host' || !msg || typeof msg !== 'object') return;
      let g = guests.get(conn.peer);
      if (!g) {
        // data can arrive just before the host sees the open event
        g = { conn, info: null, st: null };
        guests.set(conn.peer, g);
      }
      if (msg.t === 'hello') {
        g.info = {
          name: cleanName(msg.name),
          car: cleanId(msg.car),
          paint: cleanId(msg.paint),
        };
        if (msg.st && typeof msg.st === 'object') g.st = sanitizeState(msg.st);
        broadcastLobby();
        const snap = hostSnapshot();
        safeSend(conn, { t: 'snap', players: snap });
        if (handlers.onGuestJoined) handlers.onGuestJoined(conn.peer);
      } else if (msg.t === 'st') {
        g.st = sanitizeState(msg);
      }
    });

    conn.on('close', () => {
      if (guests.delete(conn.peer)) broadcastLobby();
    });

    conn.on('error', () => {
      /* close handler removes the guest */
    });
  }

  function sanitizeState(msg) {
    const num = (v, min, max) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min;
    };
    const s = num(msg.s, 0, 4000);
    const lap = Math.floor(num(msg.lap, 0, 20));
    return {
      s,
      lat: num(msg.lat, -6.5, 6.5),
      sp: num(msg.sp, 0, 90),
      lap,
      fin: Boolean(msg.fin),
      ft: Number.isFinite(Number(msg.ft)) ? Number(msg.ft) : null,
      prog: Number.isFinite(Number(msg.prog)) ? Number(msg.prog) : lap * 1100 + s,
    };
  }

  const api = {
    get role() {
      return role;
    },
    get code() {
      return roomCode;
    },
    get selfId() {
      return role === 'host' ? 'host' : ownPeerId;
    },
    /** Remote racers (everyone except you). Poll this each frame. */
    get racers() {
      if (role === 'host') {
        const out = [];
        for (const [id, g] of guests) {
          if (!g.info) continue;
          const st = g.st || { s: 0, lat: 0, sp: 0, lap: 0, fin: false, ft: null, prog: 0 };
          out.push({ id, name: g.info.name, car: g.info.car, paint: g.info.paint, ...st });
        }
        return out;
      }
      if (role === 'guest') return snapshot.filter((p) => p.id !== ownPeerId);
      return [];
    },

    /** True when a room code can be shared. */
    get connected() {
      return role !== 'offline' && Boolean(roomCode);
    },

    host({ name, car, paint }) {
      stop();
      selfInfo = { name: cleanName(name), car: cleanId(car), paint: cleanId(paint) };
      role = 'host';
      ownPeerId = 'host';
      let attempts = 0;

      const tryHost = () => {
        attempts++;
        const code = makeCode();
        const p = new Peer(PREFIX + code.toLowerCase(), { debug: 0 });
        peer = p;
        let opened = false;

        p.on('open', () => {
          if (peer !== p) return;
          opened = true;
          roomCode = code;
          if (handlers.onLobby) handlers.onLobby(roster(), { role, code });
          if (handlers.onStatus) {
            handlers.onStatus({
              state: 'hosting',
              code,
              message: `Room ${code} is open. Share the code with your friends.`,
            });
          }
        });

        p.on('connection', (conn) => {
          if (role !== 'host' || peer !== p) {
            try {
              conn.close();
            } catch {
              /* ignore */
            }
            return;
          }
          if (guests.size >= MAX_GUESTS) {
            conn.on('open', () => {
              safeSend(conn, { t: 'full' });
              setTimeout(() => {
                try {
                  conn.close();
                } catch {
                  /* ignore */
                }
              }, 120);
            });
            return;
          }
          setupGuestConn(conn);
        });

        p.on('error', (err) => {
          if (role !== 'host' || peer !== p) return;
          const type = err && err.type;
          if (!opened && type === 'unavailable-id' && attempts < 5) {
            try {
              p.destroy();
            } catch {
              /* ignore */
            }
            if (peer === p) peer = null;
            tryHost();
            return;
          }
          stop();
          if (handlers.onStatus) handlers.onStatus({ state: 'error', message: friendlyError(err) });
          if (handlers.onRoomClosed) handlers.onRoomClosed('none');
        });

        p.on('disconnected', () => {
          if (role === 'host' && peer === p && !p.destroyed) {
            try {
              p.reconnect();
            } catch {
              /* the broker is unreachable; existing data channels still work */
            }
          }
        });
      };

      tryHost();
    },

    join(codeInput, { name, car, paint }) {
      stop();
      const code = cleanCode(codeInput);
      if (!validCode(code)) {
        if (handlers.onStatus) {
          handlers.onStatus({ state: 'error', message: 'Enter the 5-character room code.' });
        }
        return false;
      }
      selfInfo = { name: cleanName(name), car: cleanId(car), paint: cleanId(paint) };
      role = 'guest';
      roomCode = code;
      if (handlers.onStatus) handlers.onStatus({ state: 'connecting', message: `Connecting to room ${code}...` });

      const p = new Peer({ debug: 0 });
      peer = p;
      let joined = false;
      let settled = false;

      const fail = (message) => {
        if (settled || peer !== p) return;
        settled = true;
        clearTimeout(joinTimer);
        joinTimer = 0;
        approachCleanup(p);
        if (handlers.onStatus) handlers.onStatus({ state: 'error', message });
        if (handlers.onRoomClosed) handlers.onRoomClosed('none');
      };

      joinTimer = setTimeout(() => {
        fail(`Room ${code} did not answer. Check the code and try again.`);
      }, JOIN_TIMEOUT_MS);

      p.on('open', () => {
        if (peer !== p) return;
        ownPeerId = p.id;
        const conn = p.connect(PREFIX + code.toLowerCase(), { reliable: true });
        hostConn = conn;

        conn.on('open', () => {
          if (hostConn !== conn) return;
          safeSend(conn, { t: 'hello', name: selfInfo.name, car: selfInfo.car, paint: selfInfo.paint });
        });

        conn.on('data', (msg) => {
          if (!msg || typeof msg !== 'object' || hostConn !== conn) return;
          if (msg.t === 'full') {
            fail('That room is full.');
          } else if (msg.t === 'lobby') {
            joined = true;
            settled = true;
            clearTimeout(joinTimer);
            joinTimer = 0;
            roomCode = validCode(String(msg.code || code)) ? String(msg.code || code) : code;
            snapshot = Array.isArray(msg.players) ? msg.players : [];
            if (handlers.onLobby) handlers.onLobby(msg.players, { role, code: roomCode });
            if (handlers.onStatus) {
              handlers.onStatus({
                state: 'joined',
                code: roomCode,
                message: `Connected to room ${roomCode}. Wait for the host to start the race.`,
              });
            }
          } else if (msg.t === 'snap') {
            snapshot = Array.isArray(msg.players) ? msg.players : [];
          } else if (msg.t === 'start') {
            if (handlers.onStart) handlers.onStart();
          }
        });

        conn.on('close', () => {
          if (hostConn !== conn) return;
          const wasJoined = joined;
          approachCleanup(p);
          if (handlers.onStatus) {
            handlers.onStatus({
              state: 'error',
              message: wasJoined ? 'The host closed the room.' : `Could not reach room ${code}. Check the code.`,
            });
          }
          if (handlers.onRoomClosed) handlers.onRoomClosed(wasJoined ? 'host' : 'none');
        });

        conn.on('error', () => {
          /* close handler reports the failure */
        });
      });

      p.on('error', (err) => {
        if (peer !== p) return;
        const type = err && err.type;
        if (type === 'peer-unavailable') fail(`Room ${code} was not found. Check the code.`);
        else fail(friendlyError(err));
      });

      return true;
    },

    /** Host only: start the race for every guest. */
    broadcastStart() {
      if (role !== 'host') return;
      for (const g of guests.values()) {
        if (g.info) safeSend(g.conn, { t: 'start' });
      }
    },

    /** Host only: tell one guest to start (used when a guest joins mid-race). */
    sendStartTo(peerId) {
      if (role !== 'host') return;
      const g = guests.get(peerId);
      if (g && g.info) safeSend(g.conn, { t: 'start' });
    },

    /** Leave the room. */
    leave(notify = true) {
      const wasRole = role;
      if (wasRole === 'host') {
        for (const g of guests.values()) safeSend(g.conn, { t: 'host-left' });
      }
      stop();
      if (wasRole !== 'offline') {
        if (handlers.onRoomClosed) handlers.onRoomClosed('self');
        if (notify && handlers.onStatus) handlers.onStatus({ state: 'idle', message: 'NOT CONNECTED' });
      }
    },

    /** Call every frame with your local race state. Throttled to 10 Hz. */
    publish(dt, local) {
      if (role === 'offline') return;
      sendAcc += dt;
      if (sendAcc < SEND_INTERVAL) return;
      sendAcc = 0;
      if (role === 'host') {
        hostState = local;
        const snap = hostSnapshot();
        for (const g of guests.values()) {
          if (g.info) safeSend(g.conn, { t: 'snap', players: snap });
        }
      } else if (role === 'guest' && hostConn && hostConn.open) {
        safeSend(hostConn, { t: 'st', ...local });
      }
    },
  };

  /** Guest failure / close cleanup (keeps the module usable afterwards). */
  function approachCleanup(p) {
    clearTimeout(joinTimer);
    joinTimer = 0;
    if (hostConn) {
      try {
        hostConn.close();
      } catch {
        /* ignore */
      }
      hostConn = null;
    }
    snapshot = [];
    if (peer === p) peer = null;
    try {
      p.destroy();
    } catch {
      /* ignore */
    }
    role = 'offline';
    roomCode = '';
    ownPeerId = '';
    sendAcc = 0;
  }

  return api;
}
