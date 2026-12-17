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

const clients = new Set<WebSocket>();

export function registerWsClient(ws: WebSocket): void {
  clients.add(ws);
  ws.on('close', () => {
    clients.delete(ws);
  });
  ws.on('error', () => {
    clients.delete(ws);
  });
}

export function broadcastWsEvent(event: WsEventPayload): void {
  const payload = JSON.stringify(event);
  for (const client of clients) {
    if (client.readyState === 1) {
      client.send(payload);
    }
  }
}

export function getWsClientCount(): number {
  return clients.size;
}
