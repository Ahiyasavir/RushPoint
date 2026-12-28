#!/usr/bin/env node
// A test participant on production: anonymous sign-in, then any callable as that phone.
//   node fake-team.mjs join <CODE> <name>            → prints the uid and token file
//   node fake-team.mjs call <tokenFile> <callable> '<json>'
import { readFileSync, writeFileSync } from 'node:fs';
const API = 'https://api.rush-point.com';
const ORIGIN = 'https://player.rush-point.com';
const env = readFileSync(new URL('../../../apps/play-web/.env', import.meta.url), 'utf8');
const key = env.match(/^VITE_FIREBASE_API_KEY=(.+)$/m)?.[1].trim().replace(/^"|"$/g, '');
const call = async (tok, name, data) => {
  const r = await fetch(`${API}/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}`, Origin: ORIGIN }, body: JSON.stringify({ data }) });
  const b = await r.json().catch(() => ({})); return b.error ?? b.result;
};
const [cmd, a, b, c] = process.argv.slice(2);
if (cmd === 'join') {
  const s = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${key}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Referer: ORIGIN + '/' }, body: JSON.stringify({ returnSecureToken: true }) })).json();
  if (!s.idToken) throw new Error(JSON.stringify(s));
  const file = `${process.env.TEMP}/team-${s.localId}.tok`; writeFileSync(file, s.idToken);
  console.log('uid', s.localId, 'token', file);
  console.log(JSON.stringify(await call(s.idToken, 'joinRun', { code: a, displayName: b, memberNames: ['בודק'] })));
} else {
  console.log(JSON.stringify(await call(readFileSync(a, 'utf8').trim(), b, JSON.parse(c ?? '{}')), null, 1));
}
