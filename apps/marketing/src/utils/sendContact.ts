/**
 * The one call this site makes: the contact callable on the API.
 *
 * Shared by the contact page, the home page contact block and the company day
 * request, so there is one reading of what the server's answers mean.
 *
 * Change: landing-home-1227.
 */
export type ContactOutcome = 'ok' | 'invalid' | 'rateLimited' | 'offline' | 'unknown';

export interface ContactPayload {
  name: string;
  email: string;
  message: string;
  language: string;
}

export async function sendContact(apiOrigin: string, payload: ContactPayload): Promise<ContactOutcome> {
  try {
    const response = await fetch(`${apiOrigin}/submitContactMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: payload }),
    });
    if (response.ok) return 'ok';

    // The callable transport reports its reason in the body. Map the ones a
    // person can act on; anything else is honestly unknown.
    let code = '';
    try {
      const body = (await response.json()) as { error?: { status?: string } };
      code = body?.error?.status ?? '';
    } catch {
      code = '';
    }
    if (code === 'INVALID_ARGUMENT') return 'invalid';
    if (code === 'RESOURCE_EXHAUSTED') return 'rateLimited';
    return 'unknown';
  } catch {
    // fetch throws on a network failure: the server never saw the message.
    return 'offline';
  }
}

/**
 * The server insists on a name, a plausible email and a message. Checked here
 * too so the person hears about it without a round trip.
 */
export function looksComplete(payload: ContactPayload): boolean {
  return (
    payload.name.trim().length > 0 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email.trim()) &&
    payload.message.trim().length > 0
  );
}
