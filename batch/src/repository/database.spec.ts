import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withVerifiedSsl } from './database.ts';

test('sslmode=require は verify-full にし、ほかの接続情報は変えない', () => {
  const url = new URL(
    withVerifiedSsl('postgresql://user:pass@example.neon.tech/neondb?channel_binding=require&sslmode=require'),
  );
  assert.equal(url.searchParams.get('sslmode'), 'verify-full');
  assert.equal(url.searchParams.get('channel_binding'), 'require');
  assert.equal(url.username, 'user');
  assert.equal(url.password, 'pass');
  assert.equal(url.pathname, '/neondb');
});

test('証明書やホスト名を検証しない可能性がある prefer・verify-ca も verify-full にする', () => {
  for (const mode of ['prefer', 'verify-ca']) {
    const url = new URL(withVerifiedSsl(`postgresql://user:pass@example.neon.tech/neondb?sslmode=${mode}`));
    assert.equal(url.searchParams.get('sslmode'), 'verify-full');
  }
});

test('sslmode がない・disable・verify-full の接続文字列と、URL でない接続文字列は変えない', () => {
  for (const connectionString of [
    'postgres://user:pass@localhost:5432/hap_counter_test',
    'postgres://user:pass@localhost:5432/hap_counter_test?sslmode=disable',
    'postgresql://user:pass@example.neon.tech/neondb?sslmode=verify-full',
    '/var/run/postgresql hap_counter_test',
  ]) {
    assert.equal(withVerifiedSsl(connectionString), connectionString);
  }
});
