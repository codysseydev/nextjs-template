// Reads one cookie of the current page by name. Returns null on the server or when the cookie is absent.
export function getCookie(name: string): string | null {
  if (typeof document === 'undefined') {
    return null;
  }
  for (const pair of document.cookie.split('; ')) {
    const separator = pair.indexOf('=');
    if (separator > 0 && pair.slice(0, separator) === name) {
      return decodeURIComponent(pair.slice(separator + 1));
    }
  }
  return null;
}
