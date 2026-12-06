// Shared Basic Auth check for the private owners' panel.
// PANEL_PASSWORD is required; PANEL_USER defaults to "admin".
export function isPanelAuthorized(authorization: string | null): boolean {
  const password = process.env.PANEL_PASSWORD;
  if (!password || !authorization?.startsWith('Basic ')) return false;
  const user = process.env.PANEL_USER || 'admin';
  try {
    const decoded = atob(authorization.slice(6));
    const i = decoded.indexOf(':');
    return decoded.slice(0, i) === user && decoded.slice(i + 1) === password;
  } catch {
    return false;
  }
}
