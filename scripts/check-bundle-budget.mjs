// Bundle-budget check (change: play-web-bundle-budget).
//
//   npm run bundle:budget --workspace=@rushpoint/scripts
//   node scripts/check-bundle-budget.mjs
//
// Reads the BUILT output of apps/play-web (run `npm run play:build` first) and
// fails when the participant app's first load gets heavier, or when a heavy
// dependency that must stay lazy has drifted into the entry chunk.
//
// Why: apps/play-web is loaded by real participants outdoors, on their own
// phones, on congested mobile data, often mid-game. A single static import
// anywhere in the module graph silently collapses a code split — the build still
// succeeds and every existing gate still passes — and the entry chunk grows by
// hundreds of kilobytes. Nothing else in the repo would notice.
//
// All decision logic is pure and unit-tested in scripts/test-bundle-budget.ts
// (synthetic fixtures, no build needed). This file only measures and prints.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { evaluateBundleBudget } from './lib/bundleBudget.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ── Policy ───────────────────────────────────────────────────────────────────
// Baseline measured 2026-07-23 from a clean `npm run play:build`, as real bytes
// on disk with gzip level 9 (Vite's own console numbers are computed from JS
// string length and undercount this app's Hebrew dictionaries — it prints
// 895.39 kB for a 902,928-byte file):
//
//   entry js   902,928 raw / 236,157 gzip
//   entry css   38,947 raw /   7,199 gzip
//   initial               243,356 gzip
//
// Budgets sit ~8% above that: large enough that ordinary feature work never
// trips them (ALL application code is ~250 KB *rendered, pre-minification*, in a
// 1.78 MB chunk that is ~75% Firebase SDK), small enough that a collapsed lazy
// boundary — MapLibre is 219,614 gzip bytes, jsqr 47,916 — overshoots by an
// order of magnitude. This is a ratchet: when a deliberate increase lands, move
// the number here with a note. Never disable the check "temporarily".
const PLAY_POLICY = {
  label: 'play-web',
  entryJs: /^assets\/index-[^/]*\.js$/,
  entryCss: /^assets\/index-[^/]*\.css$/,
  maxEntryGzipBytes: 258_000,
  // Held at the original 975_000. It was briefly moved to 980_000 when the
  // rehearsal control pushed the entry 45 B over, then moved BACK when the real
  // cause turned up: PlayScreen — and TaskRunner with it, ~2.2k lines of gameplay
  // engine — was the last statically-imported screen, so every first-time visitor
  // downloaded the whole thing to look at the JOIN screen. Splitting it
  // (apps/play-web/src/App.tsx) freed ~29.7 KB gzip and took the entry from
  // 976,544 raw to 867,029.
  //
  // The lesson worth keeping: this gate firing twice in a row was the signal, and
  // the second time the answer was NOT a bigger number. When it fires again, look
  // at what is in the entry chunk before touching these constants — the remaining
  // candidate is the i18n dictionaries, which ship BOTH languages to everyone.
  maxEntryRawBytes: 975_000,
  // 262_000 → 263_000 (2026-10-06): issue #16 (a staff identity can no longer join as a team; the
  // join screen explains and offers "switch to a player") landed 106 B over after its copy was
  // already trimmed. Looked first, as the note above asks: the entry is the Firebase SDK, JoinScreen
  // and BOTH dictionaries. The English one is ~17.8 KB gzip of source shipped to every Hebrew
  // participant on first load, and splitting it out is the real lever: it buys back ~15x this bump.
  // That touches every reader of `translations` and the i18n gates, so it is its own change.
  // 263_000 → 265_000 (2026-10-07): issues 39, 45, 46, 48 (the staff app on a computer, staff
  // chat with any team, the video in the instructions) added their Hebrew and English copy, 1,332 B
  // over. Looked again: every lazy boundary still holds (maplibre, jsqr, qrcode absent from the
  // entry); the growth is dictionary text. The English-dictionary split above is still the lever.
  // 265_000 → 266_000 (2026-12-14): race 10.12 debrief (GPS check and ask again, photo instead of
  // GPS, video sound, the player-feel pass: answer verdicts, stage cleared, leaderboard hook, finish
  // count up) landed 447 B over, almost all of it Hebrew and English copy plus ~1 KB raw of CSS
  // keyframes. Every lazy boundary still holds. The English-dictionary split remains the lever.
  // 266_000 → 268_000 (2026-12-15): overnight UX pass (join code boxes, mission peak banner and
  // arrival veil, goal gradient, rank and close race lines, real urgency, finish reveal) landed 846 B
  // over. Copy plus a few small pure helpers and keyframes; every lazy boundary still holds.
  // 268_000 → 269_000, and the entry 255_000 → 256_000 (2026-12-25): jaffa-race-screens landed 608 B
  // over. Looked first: the new screens are in the PlayScreen chunk, and making two of them lazy moved
  // the entry by 7 B. The growth is Hebrew and English copy; four unused strings were removed.
  // The English-dictionary split is still the lever.
  // 269_000 → 271_000, and the entry 256_000 → 258_000 (2026-12-27): merging the live branch with the
  // 24.12 and 27.12 player branch. Each side fit on its own; together they are 1,072 B (entry) and
  // 1,443 B (initial) over, all dictionary copy and small helpers. Every lazy boundary still holds.
  maxInitialGzipBytes: 271_000,
  // Size alone is not enough: the smallest deferred heavy dependency (qrcode,
  // 10,118 gzip bytes) is smaller than any useful headroom, so it could drift
  // into the entry chunk unnoticed. These markers are matched case-insensitively
  // in the entry chunk's text and all four are at 0 hits today.
  forbiddenMarkers: ['maplibre', 'mapbox', 'jsqr', 'qrcode'],
};

// ── Measurement ──────────────────────────────────────────────────────────────
function listAssets(distDir) {
  const out = [];
  const walk = (dir, rel) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, e.name);
      const key = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { walk(abs, key); continue; }
      const buf = fs.readFileSync(abs);
      out.push({ file: key, bytes: buf.length, gzipBytes: zlib.gzipSync(buf, { level: 9 }).length, abs });
    }
  };
  walk(distDir, '');
  return out;
}

/** Case-insensitive occurrence count of each marker inside the entry chunk. */
function countMarkers(assets, policy) {
  const entry = assets.find((a) => policy.entryJs.test(a.file));
  const counts = {};
  if (!entry) return counts; // leave them UNMEASURED → the pure logic fails them
  // Vite injects a `__vite__mapDeps` array into the entry chunk listing every
  // dynamic-import chunk's filename (for modulepreload hints). Once two lazy
  // consumers share a heavy chunk (e.g. NavMap + StaffTeamMap both importing
  // maplibre-gl), that chunk's hashed filename — "maplibre-gl-<hash>.js" —
  // appears in this manifest as a plain string, tripping the marker check even
  // though the actual dependency code stays in its own separate chunk. Strip
  // the manifest's filename array before scanning so only real code matches.
  const text = fs.readFileSync(entry.abs, 'utf8').toLowerCase().replace(/m\.f=\[[^\]]*\]/g, 'm.f=[]');
  for (const m of policy.forbiddenMarkers) {
    let n = 0;
    let i = text.indexOf(m.toLowerCase());
    while (i !== -1) { n++; i = text.indexOf(m.toLowerCase(), i + m.length); }
    counts[m] = n;
  }
  return counts;
}

function requireDist(app) {
  const dist = path.join(root, 'apps', app, 'dist');
  if (!fs.existsSync(dist)) return null;
  return dist;
}

const fmt = (n) => n.toLocaleString('en-US');

// ── Participant app — GATED ──────────────────────────────────────────────────
const playDist = requireDist('play-web');
if (!playDist) {
  console.error('\n✗ apps/play-web/dist not found — run `npm run play:build` first.\n');
  process.exit(1);
}

const playAssets = listAssets(playDist);
const result = evaluateBundleBudget({
  assets: playAssets,
  markers: countMarkers(playAssets, PLAY_POLICY),
  policy: PLAY_POLICY,
});

console.log('\n📦 play-web bundle budget (participant app — GATED)\n');
console.log(result.report);

console.log('\n  emitted chunks (raw / gzip bytes):');
for (const a of [...playAssets].sort((x, y) => y.bytes - x.bytes)) {
  console.log(`    ${fmt(a.bytes).padStart(9)} / ${fmt(a.gzipBytes).padStart(8)}  ${a.file}`);
}

// ── Creator app — INFORMATIONAL ONLY (never affects the exit code) ───────────
// Desktop-first, not the field-critical surface, and under concurrent edit.
// Reported because a shared-package regression shows up in both apps.
const creatorDist = requireDist('creator-web');
if (creatorDist) {
  const ca = listAssets(creatorDist);
  const entry = ca.find((a) => PLAY_POLICY.entryJs.test(a.file));
  const css = ca.find((a) => PLAY_POLICY.entryCss.test(a.file));
  console.log('\n📊 creator-web (informational — not gated)');
  if (entry) console.log(`    entry js   ${fmt(entry.bytes).padStart(9)} raw / ${fmt(entry.gzipBytes).padStart(8)} gzip  ${entry.file}`);
  if (css) console.log(`    entry css  ${fmt(css.bytes).padStart(9)} raw / ${fmt(css.gzipBytes).padStart(8)} gzip  ${css.file}`);
} else {
  console.log('\n📊 creator-web: no dist/ (run `npm run creator:build` to include it) — not gated.');
}

if (!result.ok) {
  console.error('\n✗ play-web bundle budget EXCEEDED. Either the growth is deliberate (move the'
    + '\n  number in scripts/check-bundle-budget.mjs, with a note) or a lazy boundary'
    + '\n  collapsed — check for a new static import of a heavy dependency.\n');
  process.exit(1);
}
console.log('\n✓ play-web bundle budget OK.\n');
