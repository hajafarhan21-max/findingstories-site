import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read=path=>readFile(new URL(`../${path}`,import.meta.url),'utf8');

test('the CRM lead list returns every lead field the page displays', async () => {
  const [route,page]=await Promise.all([read('api/admin/leads.js'),read('public/admin.js')]);
  const selected=new Set(route.match(/SELECT (id, name, phone[\s\S]*?)\s+FROM leads/)[1].split(',').map(column=>column.trim()));
  const shown=new Set([...page.matchAll(/\blead\.([a-z_]+)\b/g)].map(match=>match[1]));
  assert.ok(shown.has('acquisition_project'));
  assert.deepEqual([...shown].filter(field=>!selected.has(field)),[]);
});
