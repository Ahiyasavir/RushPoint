// player-simplify C: what the mission card's hint slot shows.
//
// Found playing the demo (14.12): the team confirmed "reveal the hint", and for the next ~19 s the
// card showed the same paid offer, greyed, with a spinner on the ANSWER button and nothing where
// the hint would go. The request was simply slow (a cold function), but the screen said nothing
// about it, so it read as "paid and got nothing". The hint text also lived only in this phone's
// memory: after a reload, or on another phone, the team that had paid was offered the hint for a
// price again.
//
// So the slot is decided here, from what is known:
//   shown     the text is here: show it, next to the answer.
//   pending   bought (or being fetched again): say it is on its way, in the hint's own place.
//   refetch   the server recorded the hint as used (`team.taskHintsUsed`) but this phone has no
//             text: offer to show it again, with no price and no confirmation (the server never
//             charges twice: requestTaskHint returns alreadyUsed).
//   offerFree the server made it free (hint auto escalation, or a test run).
//   offer     the paid offer.
//   none      no hint on this mission.
// Pinned by scripts/test-mission-countdown.ts.

export type HintSlot = 'none' | 'offer' | 'offerFree' | 'pending' | 'refetch' | 'shown';

export function hintSlot(input: {
  hasHint?: boolean; text?: string | null; pending?: boolean; used?: boolean; free?: boolean;
} | null | undefined): HintSlot {
  if (!input || !input.hasHint) return 'none';
  if (typeof input.text === 'string' && input.text.trim().length > 0) return 'shown';
  if (input.pending) return 'pending';
  if (input.used) return 'refetch';
  return input.free ? 'offerFree' : 'offer';
}
