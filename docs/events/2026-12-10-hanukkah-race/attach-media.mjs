// Puts the five uploaded place photos on the "where is this" missions of the live game.
//   node attach-media.mjs   (reads got.json = getGame output, writes upd.json, then calls ops.mjs updateGame)
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const G = 'PIAH25BedTHSYuefIKAe';
const B = `https://api.rush-point.com/uploads/gameMedia/wTYDwnEZP6MhGyaGINbumaYqKem1/games/${G}/`;
const MEDIA = {
  lion:  [B + 'lion-1796818576695.jpg',  'צילום: דור1845, ויקישיתוף (CC0)'],
  harp:  [B + 'harp-1796818579670.jpg',  'צילום: Djampa, ויקישיתוף (CC BY-SA 4.0)'],
  door:  [B + 'door-1796818582906.jpg',  'צילום: Talmoryair, ויקישיתוף (CC BY-SA 3.0)'],
  gate:  [B + 'gate-1796818586124.jpg',  'צילום: Djampa, ויקישיתוף (CC BY-SA 4.0)'],
  domes: [B + 'domes-1796818589188.jpg', 'צילום: DiggerDina, ויקישיתוף (CC BY-SA 3.0)'],
};
const g = JSON.parse(readFileSync('got.json', 'utf8')).game;
for (const st of g.stages) for (const t of st.tasks) if (MEDIA[t.id]) t.media = [{ id: t.id + '-img', kind: 'image', url: MEDIA[t.id][0], caption: MEDIA[t.id][1] }];
const payload = JSON.stringify({ gameId: G, stages: g.stages });
writeFileSync('upd.json', payload);
console.log(execFileSync('node', ['ops.mjs', 'updateGame', payload], { encoding: 'utf8' }));
