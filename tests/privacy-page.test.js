import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const page = read('public/privacy.html');

test('privacy page is routed for the forms that link to it', () => {
  const { rewrites } = JSON.parse(read('vercel.json'));
  assert.ok(rewrites.some(route => route.source === '/privacy' && route.destination === '/privacy.html'));
  assert.match(read('public/damac-lagoons-sorento.html'), /href="\/privacy"/);
});

test('privacy page discloses the services that receive enquiry data', () => {
  for (const provider of ['Vercel', 'Neon', 'OpenAI', 'Google', 'WhatsApp']) assert.match(page, new RegExp(provider));
});

test('privacy page has a contact, a date and no unfinished placeholders', () => {
  assert.match(page, /mailto:hajafarhan21@gmail\.com/);
  assert.match(page, /Last updated: \d{1,2} \w+ \d{4}/);
  assert.doesNotMatch(page, /\[[a-z][^\]]*\]|TODO|undefined/i);
});
