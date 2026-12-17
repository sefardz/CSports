import type { WebSocket } from 'ws';

export interface WsEventPayload {
  type:
    | 'connected'
    | 'comment:created'
    | 'comment:moderated'
    | 'channel:updated'
    | 'notification:new'
    | 'admin:activity';
  data: Record<string, unknown>;
}

interface TrackedSocket {
  ws: WebSocket;
  isAlive: boolean;
}

const clients = new Map<WebSocket, TrackedSocket>();
let heartbeatInterval: NodeJS.Timeout | null = null;

export function startWsHeartbeat(): void {
  if (heartbeatInterval) return;
  heartbeatInterval = setInterval(() => {
    for (const [ws, entry] of clients.entries()) {
      if (!entry.isAlive) {
        clients.delete(ws);
        ws.removeAllListeners();
        try {
          ws.terminate();
        } catch {
          // ignore
        }
        continue;
      }
      entry.isAlive = false;
      if (ws.readyState === 1) {
        try {
          ws.ping();
        } catch {
          // ignore
        }
      }
    }
  }, 25000);
}

export function stopWsHeartbeat(): void {
  if (heartbeatInterval) {
    clearInterval(heartbeatInterval);
    heartbeatInterval = null;
  }
  for (const ws of clients.keys()) {
    ws.removeAllListeners();
    try {
      ws.close(1001, 'Server shutting down');
    } catch {
      // ignore
    }
  }
  clients.clear();
}

export function registerWsClient(ws: WebSocket): void {
  const entry: TrackedSocket = { ws, isAlive: true };
  clients.set(ws, entry);

  const onPong = () => {
    entry.isAlive = true;
  };
  const cleanup = () => {
    clients.delete(ws);
    ws.off('pong', onPong);
    ws.off('close', cleanup);
    ws.off('error', cleanup);
  };

  ws.on('pong', onPong);
  ws.on('close', cleanup);
  ws.on('error', cleanup);
}

export function broadcastWsEvent(event: WsEventPayload): void {
  const payload = JSON.stringify(event);
  for (const ws of clients.keys()) {
    if (ws.readyState === 1) {
      try {
        ws.send(payload);
      } catch {
        // ignore transient send error
      }
    }
  }
}

export function getWsClientCount(): number {
  return clients.size;
}
