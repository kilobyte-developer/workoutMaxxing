/**
 * Keeps the OAuth redirect out of the router.
 *
 * Google sign-in returns to `workoutmaxxing:///auth-callback?code=…`. That
 * link is for the auth layer, not a screen: `signInWithGoogle` (which is
 * waiting on it) and AuthProvider's deep-link listener turn the code into a
 * session. Left alone, the router would also try to open `/auth-callback`,
 * find no route, and cover the app with "Unmatched Route".
 *
 * - While the app is running, returning null makes the router ignore the link.
 *   The sign-in screen stays where it is, and the auth group moves to the tabs
 *   once the session lands.
 * - On a cold start (Android killed the app while the browser was in front)
 *   the app opens at `/`, where the entry gate shows the loading state until
 *   AuthProvider has finished the exchange, then routes as usual.
 *
 * The match is the same `includes('auth-callback')` AuthProvider uses, so the
 * router skips exactly the links the auth layer consumes. This runs outside
 * React and must never throw.
 */
export function redirectSystemPath({
  path,
  initial,
}: {
  path: string;
  initial: boolean;
}): string | null {
  if (typeof path !== 'string' || !path.includes('auth-callback')) return path;
  return initial ? '/' : null;
}
