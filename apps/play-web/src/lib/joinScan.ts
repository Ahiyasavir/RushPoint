// What a scanned QR means on the join screen (change: player-ux-night-1227). Pure and total.
//
// Two QRs exist in the field: the team phone's "add a phone" QR (?code=<RUN>&join=<TEAM>, see
// deviceJoinLink.ts) and the organizer's event link (?code=<RUN>). A plain printed code counts too.
// Anything else (a station QR, a website) returns null so the scanner can say it is the wrong code.
// The server still decides whether the code exists.
import { normalizeDeviceCode } from './deviceJoinLink';

export interface JoinScan { code: string; deviceCode?: string }

const CODE = /^[A-Z0-9]{4,12}$/;

export function parseJoinScan(raw: unknown): JoinScan | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text) return null;
  if (!text.includes('://')) {
    const code = text.toUpperCase();
    return CODE.test(code) ? { code } : null;
  }
  let params: URLSearchParams;
  try { params = new URL(text).searchParams; } catch { return null; }
  const code = (params.get('code') ?? '').trim().toUpperCase();
  if (!CODE.test(code)) return null;
  const deviceCode = normalizeDeviceCode(params.get('join'));
  return deviceCode ? { code, deviceCode } : { code };
}
