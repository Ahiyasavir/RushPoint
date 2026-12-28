#!/usr/bin/env node
// Signed in as the creator (custom token minted on the VPS, like import-game.mjs), call any callable.
//   node ops.mjs <callable> '<json data>'
//   node ops.mjs upload <gameId> <name> <file.jpg>   (uploads a local picture to the game's media folder, prints the url)
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const UID = process.env.RP_UID ?? 'wTYDwnEZP6MhGyaGINbumaYqKem1';
const VPS = 'root@31.70.107.184';
const API = 'https://api.rush-point.com';
const ORIGIN = 'https://creator.rush-point.com';
const admin = (js) => execFileSync('ssh', ['-o', 'BatchMode=yes', VPS,
  `docker exec rushpoint-api-1 node -e "const a=require('firebase-admin');a.apps.length||a.initializeApp();${js}"`],
  { encoding: 'utf8' }).trim();
const env = readFileSync(new URL('../../../apps/creator-web/.env', import.meta.url), 'utf8');
const key = env.match(/^VITE_FIREBASE_API_KEY=(.+)$/m)?.[1].trim().replace(/^"|"$/g, '');
const customToken = admin(`a.auth().createCustomToken('${UID}').then(t=>{process.stdout.write(t);process.exit(0)})`);
const s = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${key}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: customToken, returnSecureToken: true }) })).json();
const idToken = s.idToken; if (!idToken) throw new Error('sign-in failed');

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === 'upload') {
  const [gameId, name, file] = rest;
  const path = `gameMedia/${UID}/games/${gameId}/${name}-${Date.now()}.jpg`;
  const r = await fetch(`${API}/upload?path=${encodeURIComponent(path)}`, { method: 'PUT', headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'image/jpeg', Origin: ORIGIN }, body: readFileSync(file) });
  console.log(r.status, await r.text());
} else if (cmd === 'ingest') {
  const [gameId, taskId, url] = rest;
  const path = `gameMedia/${UID}/games/${gameId}/${taskId}-${Date.now()}.jpg`;
  const r = await fetch(`${API}/ingest-url`, { method: 'POST', headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json', Origin: ORIGIN }, body: JSON.stringify({ url, path }) });
  console.log(r.status, await r.text());
} else {
  const r = await fetch(`${API}/${cmd}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}`, Origin: ORIGIN }, body: JSON.stringify({ data: JSON.parse(rest[0] ?? '{}') }) });
  const body = await r.json().catch(() => ({}));
  console.log(JSON.stringify(body.error ?? body.result, null, 1));
}
