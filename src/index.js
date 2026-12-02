const MAX = 15;
const HARF = "ABCDEFGHJKLMNPRSTUVYZ23456789";
const CORS = { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" };

function yeniKod(onek) {
  let k = onek;
  for (let i = 0; i < 4; i++) k += HARF[Math.floor(Math.random() * HARF.length)];
  return k;
}

export class Lobby {
  constructor(ctx, env) {
    this.ctx = ctx;
  }
  async fetch(request) {
    const url = new URL(request.url);
    const odalar = (await this.ctx.storage.get("odalar")) || {};
    if (url.pathname === "/hizli") {
      let kod = null, enCok = -1;
      for (const k in odalar) {
        const n = odalar[k];
        if (n < MAX && n > enCok) { kod = k; enCok = n; }
      }
      if (!kod) { kod = yeniKod("H"); odalar[kod] = 0; await this.ctx.storage.put("odalar", odalar); }
      return new Response(JSON.stringify({ kod }), { headers: CORS });
    }
    if (url.pathname === "/say") {
      const kod = url.searchParams.get("kod");
      const n = parseInt(url.searchParams.get("n"), 10);
      if (n <= 0) delete odalar[kod]; else odalar[kod] = n;
      await this.ctx.storage.put("odalar", odalar);
      return new Response("ok");
    }
    return new Response("lobi");
  }
}

export class GameRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }
  async bildir(sayi) {
    const kod = await this.ctx.storage.get("kod");
    if (!kod || kod[0] !== "H") return;
    const lobi = this.env.LOBBY.get(this.env.LOBBY.idFromName("ana"));
    await lobi.fetch("https://lobi/say?kod=" + kod + "&n=" + sayi);
  }
  digerlerine(ws, obj) {
    const m = JSON.stringify(obj);
    for (const s of this.ctx.getWebSockets()) {
      if (s !== ws) { try { s.send(m); } catch (e) {} }
    }
  }
  async fetch(request) {
    const kod = new URL(request.url).pathname.split("/")[2].toUpperCase();
    await this.ctx.storage.put("kod", kod);
    if (this.ctx.getWebSockets().length >= MAX) {
      return new Response("Oda dolu", { status: 403 });
    }
    const n = ((await this.ctx.storage.get("n")) || 0) + 1;
    await this.ctx.storage.put("n", n);
    const kimlik = { id: "o" + n, ad: "Oyuncu " + n };
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(kimlik);
    const hepsi = this.ctx.getWebSockets();
    const oyuncular = hepsi.filter((s) => s !== server).map((s) => s.deserializeAttachment()).filter(Boolean);
    server.send(JSON.stringify({ t: "hosgeldin", kod: kod, sayi: hepsi.length, id: kimlik.id, ad: kimlik.ad, oyuncular: oyuncular }));
    this.digerlerine(server, { t: "girdi", id: kimlik.id, ad: kimlik.ad, sayi: hepsi.length });
    await this.bildir(hepsi.length);
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws, message) {
    if (typeof message !== "string" || message.length > 400) return;
    let d;
    try { d = JSON.parse(message); } catch (e) { return; }
    if (d.t !== "p") return;
    const a = ws.deserializeAttachment();
    if (!a) return;
    this.digerlerine(ws, { t: "p", id: a.id, x: d.x, y: d.y, z: d.z, r: d.r, s: d.s, c: d.c });
  }
  async ayril(ws) {
    const a = ws.deserializeAttachment();
    const kalan = this.ctx.getWebSockets().filter((s) => s !== ws);
    if (a) {
      const m = JSON.stringify({ t: "cikti", id: a.id, sayi: kalan.length });
      for (const s of kalan) { try { s.send(m); } catch (e) {} }
    }
    await this.bildir(kalan.length);
  }
  async webSocketClose(ws, code) {
    try { ws.close(1000, "bye"); } catch (e) {}
    await this.ayril(ws);
  }
  async webSocketError(ws) {
    await this.ayril(ws);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/hizli") {
      const lobi = env.LOBBY.get(env.LOBBY.idFromName("ana"));
      const r = await lobi.fetch(new Request(request.url));
      return new Response(await r.text(), { headers: CORS });
    }
    if (url.pathname === "/ozel") {
      return new Response(JSON.stringify({ kod: yeniKod("P") }), { headers: CORS });
    }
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
