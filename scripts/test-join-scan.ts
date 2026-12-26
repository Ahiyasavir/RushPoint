// player-ux-night-1227: the join screen reads a QR with the camera. Two QRs exist in the field: the
// team phone's "add a phone" QR (?code=<RUN>&join=<TEAM>) and the organizer's event link (?code=<RUN>).
// A station QR (RP1:...) or a random QR must be refused, never guessed into a code.
import { parseJoinScan } from '../apps/play-web/src/lib/joinScan';
import { buildDeviceJoinLink } from '../apps/play-web/src/lib/deviceJoinLink';

let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) console.log(`PASS  ${name}`); else { failed++; console.log(`FAIL  ${name}`, JSON.stringify(got)); }
};

eq('the add-phone QR gives both codes', parseJoinScan(buildDeviceJoinLink('https://player.rush-point.com', 'ABC234', 'XY7K9Q')), { code: 'ABC234', deviceCode: 'XY7K9Q' });
eq('an event link gives the run code', parseJoinScan('https://player.rush-point.com/?code=abc234'), { code: 'ABC234' });
eq('the order of params does not matter', parseJoinScan('http://127.0.0.1:5181/?join=xy7k9q&code=abc234'), { code: 'ABC234', deviceCode: 'XY7K9Q' });
eq('a printed six character code is a run code', parseJoinScan('  abc234 '), { code: 'ABC234' });
eq('a station QR is not a join', parseJoinScan('RP1:secret'), null);
eq('a random website is not a join', parseJoinScan('https://example.com/menu'), null);
eq('a sentence is not a join', parseJoinScan('hello there friends'), null);
eq('nothing is not a join', parseJoinScan(''), null);
eq('junk types are not a join', parseJoinScan(undefined), null);
eq('a link whose code is too short is not a join', parseJoinScan('https://x.test/?code=ab'), null);

if (failed) { console.log(`\n${failed} FAILED`); process.exit(1); }
console.log('\nALL JOIN SCAN TESTS PASSED');
