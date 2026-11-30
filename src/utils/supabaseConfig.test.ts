import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSupabaseConfig } from './supabaseConfig';

test('validateSupabaseConfig flags missing env vars when empty', () => {
  const res = validateSupabaseConfig('', '');
  assert.equal(res.configured, false);
  assert.deepEqual(res.missingVars, ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']);
  assert.equal(res.issues.length, 0);
});

test('validateSupabaseConfig rejects placeholder values and non-HTTPS URLs', () => {
  const placeholder = validateSupabaseConfig(
    'https://YOUR_PROJECT.supabase.co',
    'YOUR_ANON_KEY_PLACEHOLDER_123456'
  );
  assert.equal(placeholder.configured, false);
  assert.equal(placeholder.issues.length, 2);

  const httpOnly = validateSupabaseConfig(
    'http://abcdefgh.supabase.co',
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.valid_key_payload'
  );
  assert.equal(httpOnly.configured, false);
  assert.match(httpOnly.issues[0], /https:\/\//);
});

test('validateSupabaseConfig accepts valid HTTPS Supabase URL and anon key', () => {
  const valid = validateSupabaseConfig(
    ' https://abcdefghijklmno.supabase.co ',
    ' eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.valid_anon_key_payload '
  );
  assert.equal(valid.configured, true);
  assert.equal(valid.missingVars.length, 0);
  assert.equal(valid.issues.length, 0);
  assert.equal(valid.supabaseUrl, 'https://abcdefghijklmno.supabase.co');
});
