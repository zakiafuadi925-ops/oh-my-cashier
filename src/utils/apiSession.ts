export interface ApiStoreMembership {
  storeId: string;
  role: 'owner' | 'manager' | 'cashier' | 'viewer';
}

export interface ApiSession {
  token: string;
  expiresAt: string;
  user: { id: string; email: string };
  stores: ApiStoreMembership[];
}

// Keep bearer credentials in process memory only. A page reload requires login again.
let activeSession: ApiSession | null = null;

export function getApiSession(): ApiSession | null {
  return activeSession;
}

export function setApiSession(session: ApiSession | null): void {
  activeSession = session;
}
