/** Κοινά για τις δύο λήψεις του φακέλου (xlsx, zip). */

export function parseMonth(req: Request): string | null {
  const month = new URL(req.url).searchParams.get('month') ?? '';
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : null;
}

/**
 * Ελληνικό όνομα αρχείου: RFC 5987 για ό,τι το καταλαβαίνει, και ΔΙΑΒΑΣΤΟ λατινικό `filename` για
 * τα υπόλοιπα — σκέτη αντικατάσταση με «_» θα έδινε «_________ 2026-11.xlsx».
 */
export function attachment(name: string, ascii: string): string {
  return `attachment; filename="${ascii.replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}
