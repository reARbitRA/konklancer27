import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPrivateOrReservedIp, validateExternalEndpointUrl } from './urlSecurity';

test('isPrivateOrReservedIp flags loopback, private RFC1918, cloud metadata, and IPv4-mapped IPv6', () => {
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrReservedIp('172.16.0.1'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.10'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('fc00::1'), true);

  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);
  assert.equal(isPrivateOrReservedIp('104.18.32.7'), false);
  assert.equal(isPrivateOrReservedIp('2606:4700:4700::1111'), false);
});

test('validateExternalEndpointUrl blocks SSRF hostnames, credentials, protocols, and private DNS resolutions', async () => {
  const local = await validateExternalEndpointUrl('http://localhost:11434/v1');
  assert.equal(local.ok, false);
  assert.equal(local.code, 'SSRF_BLOCKED');

  const metadata = await validateExternalEndpointUrl('http://169.254.169.254/latest/meta-data');
  assert.equal(metadata.ok, false);
  assert.equal(metadata.code, 'SSRF_BLOCKED');

  const proto = await validateExternalEndpointUrl('file:///etc/passwd');
  assert.equal(proto.ok, false);
  assert.equal(proto.code, 'UNSUPPORTED_PROTOCOL');

  const creds = await validateExternalEndpointUrl('https://user:secret@api.example.com/v1');
  assert.equal(creds.ok, false);
  assert.equal(creds.code, 'CREDENTIALS_FORBIDDEN');

  const dnsPrivate = await validateExternalEndpointUrl('https://evil.example.com/v1', {
    lookup: async () => [{ address: '10.0.0.42', family: 4 }],
  });
  assert.equal(dnsPrivate.ok, false);
  assert.equal(dnsPrivate.code, 'SSRF_BLOCKED');

  const publicOk = await validateExternalEndpointUrl('https://api.deepseek.com/v1', {
    lookup: async () => [{ address: '104.18.32.7', family: 4 }],
  });
  assert.equal(publicOk.ok, true);
  assert.deepEqual(publicOk.resolvedIps, ['104.18.32.7']);
});
