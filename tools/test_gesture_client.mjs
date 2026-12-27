import assert from 'node:assert/strict';
import { GestureClient } from '../gesture-client.js';

const reply = body => ({ ok: true, json: () => body });
const calls = [], frames = [], failures = [];
const delayed = Promise.withResolvers();
const waiting = Promise.withResolvers();
let polls = 0;
const client = new GestureClient('demo', {
  clientId: 'test-tab',
  async request(url, options) {
    calls.push(url);
    assert.equal(options.headers['X-Star-Client'], 'test-tab');
    assert.equal(options.headers['X-Star-Key'], 'demo');
    assert.equal(options.cache, 'no-store');
    if (url.startsWith('/api/hands')) {
      assert.equal(options.method, 'GET');
      if (++polls === 1) {
        waiting.resolve();
        return delayed.promise;
      }
      return reply({phase:'on', frame:2});
    }
    assert.equal(options.method, 'POST');
    return reply({ phase: url === '/api/start' ? 'loading' : 'off' });
  },
});
const callbacks = {
  preview: () => true,
  onPacket: packet => frames.push(packet.frame),
  onDisconnect: stage => failures.push(stage),
};
const previous = client.start(callbacks);
await waiting.promise;
const stopping = client.stop();
const next = client.start({ ...callbacks, preview: () => false });
await Promise.all([stopping, next]);
delayed.resolve(reply({phase:'on', frame:1}));
await previous;
await client.stop();
assert.deepEqual(frames, [2]);
assert.deepEqual(failures, []);
assert.deepEqual(calls, ['/api/start', '/api/hands?preview=1', '/api/stop',
                         '/api/start', '/api/hands?preview=0', '/api/stop']);
assert.equal(client.timer, null);
console.log('PASS: start/stop ordering, preview flag, stale packets discarded across reconnects');

let attempts = 0;
const retry = new GestureClient('test', {
  clientId: 'retry-tab',
  async request() {
    attempts++;
    if (attempts === 1) return {ok:false, status:503};
    if (attempts === 2) return reply({ phase:'loading' });
    if (attempts === 3) throw new Error('poll disconnected');
    return reply({ phase:'error', message:'busy' });
  },
});
await retry.start(callbacks);
await retry.start(callbacks);
let error;
await retry.start({ ...callbacks, onPacket: packet => { error = packet.message; } });
assert.deepEqual(failures, ['start', 'poll']);
assert.equal(error, 'busy');
assert.equal(retry.timer, null);
assert.equal(attempts, 4);
console.log('PASS: retry after HTTP and transport errors, no polling after owner conflict');
