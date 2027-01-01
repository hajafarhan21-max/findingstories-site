import { access, cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';

const staticEntries = ['index.html', 'admin.html', 'open-house.html', 'event-admin.html'];
const requiredFunctions = [
  'api/health.js',
  'api/leads.js',
  'api/admin/login.js',
  'api/admin/logout.js',
  'api/admin/leads.js',
  'api/admin/leads/update.js',
  'api/events/slots.js',
  'api/events/rsvp.js',
  'api/events/visit.js',
  'api/admin/events.js',
  'api/acceptance/events.js'
  ,'api/acquisition.js'
];

await rm('dist', { recursive: true, force: true });
await mkdir('dist');
for (const file of staticEntries) {
  await access(file);
  await cp(file, `dist/${file}`, { recursive: true });
}
await mkdir('dist/generated/intelligence/dld',{recursive:true});
try { for (const file of await readdir('generated/intelligence/dld')) await cp(`generated/intelligence/dld/${file}`,`dist/generated/intelligence/dld/${file}`,{recursive:true}); } catch { /* A snapshot is created only after a successful manual import. */ }
// The market scripts always request this file. Without an import, publish an explicit
// "unavailable" record (never figures) so visitors do not trigger a missing-file error.
const marketSnapshot='dist/generated/intelligence/dld/market-metrics.json';
try { await access(marketSnapshot); } catch { await writeFile(marketSnapshot,JSON.stringify({status:'unavailable',metrics:{}})+'\n'); }
for (const file of await readdir('public')) {
  await cp(`public/${file}`, `dist/${file}`, { recursive: true });
}
if(process.env.VERCEL_ENV&&process.env.VERCEL_ENV!=='production'){
  const homepage=await readFile('dist/index.html','utf8');
  await writeFile('dist/index.html',homepage.replace('<head>','<head><meta name="robots" content="noindex,nofollow">'));
  await writeFile('dist/robots.txt','User-agent: *\nDisallow: /\n');
  await rm('dist/sitemap.xml',{force:true});
}
// Vercel bundles root api/ files as Functions rather than copying them into outputDirectory.
// Failing here gives a useful build error if a route is accidentally renamed or omitted.
for (const file of requiredFunctions) await access(file);

console.log(`Production output ready: ${staticEntries.length} static entries and ${requiredFunctions.length} Vercel Functions validated.`);
