export class GameRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
  }
  async fetch(request) {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws, message) {
    for (const s of this.ctx.getWebSockets()) {
      if (s !== ws) s.send(message);
    }
  }
  async webSocketClose(ws, code) {
    ws.close(code, "bye");
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/oda/")) {
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("WebSocket gerekli", { status: 426 });
      }
      const kod = url.pathname.split("/")[2].toUpperCase();
      const id = env.GAME_ROOM.idFromName(kod);
      return env.GAME_ROOM.get(id).fetch(request);
    }
    return new Response("Hain Kim? sunucusu calisiyor");
  },
};
