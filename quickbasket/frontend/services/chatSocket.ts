'use client';

import { io, type Socket } from 'socket.io-client';

let sharedSocket: Socket | null = null;
let referenceCount = 0;

function getSocket() {
  if (!sharedSocket) {
    const url = process.env.NEXT_PUBLIC_API_URL
      || (process.env.NODE_ENV === 'development' ? 'http://localhost:5000' : window.location.origin);
    sharedSocket = io(url, {
      autoConnect: false,
      withCredentials: true,
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 8000
    });
  }
  return sharedSocket;
}

export function acquireChatSocket() {
  const socket = getSocket();
  referenceCount += 1;
  if (!socket.connected && !socket.active) socket.connect();
  let released = false;

  return {
    socket,
    release() {
      if (released) return;
      released = true;
      referenceCount = Math.max(0, referenceCount - 1);
      if (referenceCount === 0) {
        socket.disconnect();
        sharedSocket = null;
      }
    }
  };
}
