import test from 'node:test';
import assert from 'node:assert/strict';
import { originOk } from '../functions/_partners.js';

const partner = { origins: ['https://ocula.fun', 'https://*.ocula.fun'] };

test('partner origins: exact and one wildcard label pass', () => {
  assert.equal(originOk(partner, 'https://ocula.fun'), true);
  assert.equal(originOk(partner, 'https://app.ocula.fun'), true);
});

test('partner origins: suffix lookalikes are not origins of the partner', () => {
  // A path/query/fragment ending in the partner domain is not that origin.
  assert.equal(originOk(partner, 'https://evil.example/.ocula.fun'), false);
  assert.equal(originOk(partner, 'https://evil.example/?x=.ocula.fun'), false);
  assert.equal(originOk(partner, 'https://evil.example#.ocula.fun'), false);
  // The CSP frame-ancestors wildcard covers one label, not nested subdomains.
  assert.equal(originOk(partner, 'https://a.b.ocula.fun'), false);
  // Other schemes, ports and userinfo are not the configured origin.
  assert.equal(originOk(partner, 'http://app.ocula.fun'), false);
  assert.equal(originOk(partner, 'https://app.ocula.fun:8443'), false);
  assert.equal(originOk(partner, 'https://app.ocula.fun@evil.example'), false);
});
