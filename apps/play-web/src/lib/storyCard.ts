// Generates a branded, share-ready "story" image (1080×1920) of a team's result
// — the viral artifact participants post to Instagram/WhatsApp stories. Drawn on
// a canvas at share time, so there are no static assets and no server round-trip.
import { stampBrand } from './brandWatermark';
import { routeShare, type ShareOutcome } from './shareLadder';
import type { IconName } from '@rushpoint/shared';
import { drawIcon } from './canvasIcon';
import { badgeRowX } from './badges';
import { drawText } from './canvasText';

export interface StoryCardData {
  gameName: string;
  teamName: string;
  score: number;
  rank?: number;
  totalTime?: string;
  stagesDone?: string;
  badges?: { icon: IconName; hex: string }[]; // earned album badges (player-ux-hooked)
  ctaUrl: string; // shown as the "create your own" call-to-action
  headline?: string; // big banner word(s); defaults to FINISHED!
  scoreLabel?: string; // label under the big number; defaults to POINTS
  heroValue?: string; // overrides the big number (used for the time_only finish time)
  rankLabel?: string; // chip label; defaults to RANK
  timeLabel?: string; // chip label; defaults to TIME
  stagesLabel?: string; // chip label; defaults to STAGES
  ctaText?: string; // tagline; defaults to 'Build your own live race'. Every real
                     // caller supplies this from shareCardLabels.ts, so the default
                     // below is a last resort, not a shipped string.
}

const W = 1080;
const H = 1920;

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, max: number, start: number) {
  let size = start;
  do {
    ctx.font = `700 ${size}px Inter, system-ui, sans-serif`;
    if (ctx.measureText(text).width <= max) break;
    size -= 4;
  } while (size > 24);
  return size;
}

export async function buildStoryCard(data: StoryCardData): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Warm "Trail" gradient background.
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#FB923C');
  bg.addColorStop(0.55, '#F97316');
  bg.addColorStop(1, '#9A3412');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'center';

  // Trophy
  drawIcon(ctx, 'trophy', W / 2, 390, 230, '#ffffff');

  // Banner headline (FINISHED! / WE'RE #1! / ON THE TRAIL …)
  ctx.fillStyle = '#ffffff';
  const headline = data.headline ?? 'FINISHED!';
  const hlSize = fitText(ctx, headline, W - 120, 110);
  ctx.font = `800 ${hlSize}px Outfit, Inter, sans-serif`;
  drawText(ctx, headline, W / 2, 610);

  // Game name (fit to width). Guard against undefined so the share card never
  // renders the literal "undefined" on this public/viral surface.
  const gameName = data.gameName ?? '';
  const gnSize = fitText(ctx, gameName, W - 160, 52);
  ctx.font = `600 ${gnSize}px Inter, sans-serif`;
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  drawText(ctx, gameName, W / 2, 700);

  // Team name
  const teamName = data.teamName ?? '';
  const tnSize = fitText(ctx, teamName, W - 220, 44);
  ctx.font = `500 ${tnSize}px Inter, sans-serif`;
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  drawText(ctx, teamName, W / 2, 770);

  // The badges the team earned, one disc each, between the names and the score.
  const badges = data.badges ?? [];
  badgeRowX(badges.length).forEach((x, i) => {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, 860, 42, 0, Math.PI * 2);
    ctx.fill();
    drawIcon(ctx, badges[i].icon, x, 860, 48, badges[i].hex);
  });

  // Big score
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 320px Outfit, Inter, sans-serif';
  drawText(ctx, data.heroValue ?? String(data.score), W / 2, 1170);
  ctx.font = '600 46px Inter, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  drawText(ctx, data.scoreLabel ?? 'POINTS', W / 2, 1240);

  // Stat chips (rank · time · stages) — only those present
  const chips: [string, string][] = [];
  if (data.rank) chips.push([data.rankLabel ?? 'RANK', `#${data.rank}`]);
  if (data.totalTime) chips.push([data.timeLabel ?? 'TIME', data.totalTime]);
  if (data.stagesDone) chips.push([data.stagesLabel ?? 'STAGES', data.stagesDone]);
  if (chips.length) {
    const cw = 290, ch = 180, gap = 28;
    const totalW = chips.length * cw + (chips.length - 1) * gap;
    let x = (W - totalW) / 2;
    const y = 1360;
    for (const [label, value] of chips) {
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      roundRect(ctx, x, y, cw, ch, 28);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 72px Outfit, Inter, sans-serif';
      drawText(ctx, value, x + cw / 2, y + 100);
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.font = '600 30px Inter, sans-serif';
      drawText(ctx, label, x + cw / 2, y + 145);
      x += cw + gap;
    }
  }

  // CTA tagline (the value prop); the logo + URL + scannable QR ride along via the
  // shared brand stamp on the bottom edge, so every share is one scan from joining.
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 48px Outfit, Inter, sans-serif';
  drawText(ctx, data.ctaText ?? 'Build your own live race', W / 2, 1690);

  await stampBrand(ctx, {
    width: W,
    height: H,
    urlText: data.ctaUrl.replace(/^https?:\/\//, ''),
    qrTarget: data.ctaUrl,
    logoSrc: '/icon.svg',
  });

  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png', 0.92));
}

// Build the card and share it: mobile → native share sheet (Instagram/WhatsApp/
// stories); desktop or no file-share support → downloads the PNG / copies the
// text. The ladder itself lives in lib/shareLadder.ts so a cancelled share sheet
// stays distinguishable from a broken one (it used to return 'failed' for both,
// which made the finish screen's share button dead on real failures).
export async function shareStoryCard(data: StoryCardData, text: string): Promise<ShareOutcome> {
  try {
    const blob = await buildStoryCard(data);
    return await routeShare({ blob, filename: 'rushpoint.png', text });
  } catch { return 'failed'; }
}
