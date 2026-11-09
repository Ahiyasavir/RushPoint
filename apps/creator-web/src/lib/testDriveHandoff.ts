// The test drive hand-off (change: creator-activation-funnel), extracted from the Builder so the
// run console's "try it alone" opens the player side the SAME way.
//
// The tab has to be opened synchronously inside the click, before any await: a window.open after
// the launch round trip is no longer a user gesture and every phone browser blocks it. So the
// caller opens a blank tab first, launches, then hands the tab the play URL. If the browser
// blocked the tab anyway, this tab goes instead, so the button still does what it says.

/** `testdrive` asks play-web to join without the registration form. It is a hint only: the
 *  server's run.isTestDrive is what actually authorizes it (see lib/testDriveAutoJoin.ts). */
export function testDriveUrl(playUrl: string, accessCode: string): string {
  return `${playUrl}/?code=${encodeURIComponent(accessCode)}&testdrive=1`;
}

/** Call synchronously inside the click handler. Null when the browser blocked it. */
export function openPlayTab(): Window | null {
  try { return window.open('about:blank', '_blank'); } catch { return null; }
}

/** Send the opened tab (or, if it was blocked, this tab) to the test drive. */
export function handOffTestDrive(playTab: Window | null, url: string): void {
  if (playTab) {
    playTab.location.replace(url);
    try { playTab.opener = null; } catch { /* cross-origin once navigated */ }
    return;
  }
  window.location.assign(url);
}

/** A tab opened for a launch that then failed must not be left blank and focused. */
export function closePlayTab(playTab: Window | null): void {
  try { playTab?.close(); } catch { /* already gone */ }
}
