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
