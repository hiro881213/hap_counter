import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { withVerifiedSsl } from './database.ts';

describe('withVerifiedSsl', () => {
  it('replaces sslmode=require with verify-full and keeps other parameters', () => {
    const url = new URL(
      withVerifiedSsl('postgresql://user:pass@example.neon.tech/neondb?channel_binding=require&sslmode=require'),
    );
    assert.equal(url.searchParams.get('sslmode'), 'verify-full');
    assert.equal(url.searchParams.get('channel_binding'), 'require');
    assert.equal(url.username, 'user');
    assert.equal(url.password, 'pass');
    assert.equal(url.pathname, '/neondb');
  });

  it('upgrades prefer and verify-ca to verify-full', () => {
    for (const mode of ['prefer', 'verify-ca']) {
      const url = new URL(withVerifiedSsl(`postgresql://user:pass@example.neon.tech/neondb?sslmode=${mode}`));
      assert.equal(url.searchParams.get('sslmode'), 'verify-full');
    }
  });

  it('keeps URLs without sslmode or with disable or verify-full unchanged', () => {
    for (const connectionString of [
      'postgres://user:pass@localhost:5432/hap_counter_test',
      'postgres://user:pass@localhost:5432/hap_counter_test?sslmode=disable',
      'postgresql://user:pass@example.neon.tech/neondb?sslmode=verify-full',
    ]) {
      assert.equal(withVerifiedSsl(connectionString), connectionString);
    }
  });
});
