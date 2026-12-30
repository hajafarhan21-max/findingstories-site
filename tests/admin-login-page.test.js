import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';

for (const page of ['admin.html', 'event-admin.html']) {
  test(`${page} loads its scripts and styles from the deployed output root`, async () => {
    const html = await readFile(page, 'utf8');
    const assets = [...html.matchAll(/(?:src|href)="(\/[^"]+\.(?:js|css))"/g)].map(match => match[1]);
    assert.ok(assets.some(asset => asset.endsWith('.js')));
    // scripts/build.mjs copies the contents of public/ to the output root.
    for (const asset of assets) await access(`public${asset}`);
  });

  test(`${page} never puts credentials in the address bar if its script fails to load`, async () => {
    const html = await readFile(page, 'utf8');
    const [form] = html.match(/<form id="login-form"[^>]*>[\s\S]*?<\/form>/);
    assert.match(form, /^<form[^>]*method="post"/);
    // The login API identifies the user by email, so both fields are required.
    assert.match(form, /name="email"/);
    assert.match(form, /name="password"/);
  });
}
