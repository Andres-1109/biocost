// The access token lives only in memory (never localStorage), so an XSS can't
// read a long-lived credential. The refresh token is an httpOnly cookie the
// browser sends to /auth/refresh; a page reload restores the session from it.

let accessToken: string | null = null;

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

// The active company, sent on every request so the service worker can keep
// each membership's cached reads apart (and serve them offline, when there
// may be no access token yet). Not a credential: the server ignores it.
let activeMembershipId: string | null = null;

export function getActiveMembershipId(): string | null {
  return activeMembershipId;
}

export function setActiveMembershipId(id: string | null): void {
  activeMembershipId = id;
}
