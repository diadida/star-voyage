// Transport for one browser tab. This layer has no rendering or DOM dependency.
export class GestureClient {
  constructor(key, {
    clientId = crypto.randomUUID?.() || Math.random().toString(36).slice(2),
    request = (url, options) => fetch(url, options),
  } = {}) {
    this.ready = Boolean(key);
    this.headers = { 'X-Star-Key': key, 'X-Star-Client': clientId };
    this.request = request;
    this.commands = Promise.resolve();
    this.generation = 0;
    this.timer = null;
  }

  async api(path, method = 'GET') {
    const response = await this.request(path, {
      method, cache: 'no-store', headers: this.headers,
      keepalive: method === 'POST', signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error('Local hand service: ' + response.status);
    return response.json();
  }

  command(path) {
    // Preserve start → stop → start even when the first response is delayed.
    this.commands = this.commands.catch(() => {}).then(() => this.api(path, 'POST'));
    return this.commands;
  }

  stop(send = true) {
    ++this.generation;
    clearTimeout(this.timer);
    this.timer = null;
    if (send && this.ready) return this.command('/api/stop').catch(() => {});
  }

  async start({ preview, onPacket, onDisconnect }) {
    clearTimeout(this.timer);
    const generation = ++this.generation;
    const current = () => generation === this.generation;
    const poll = async () => {
      if (!current()) return;
      try {
        const packet = await this.api('/api/hands?preview=' + (preview() ? '1' : '0'));
        if (!current()) return;
        onPacket(packet);
        if (!current() || packet.phase === 'error' || packet.phase === 'off') return;
        const delay = packet.phase === 'loading' ? 180 : preview() ? 65 : 45;
        this.timer = setTimeout(poll, delay);
      } catch {
        if (current()) onDisconnect('poll');
      }
    };
    try {
      const result = await this.command('/api/start');
      if (!current()) return;
      if (result.phase === 'error' || result.phase === 'off') onPacket(result);
      else await poll();
    } catch {
      if (current()) onDisconnect('start');
    }
  }
}
