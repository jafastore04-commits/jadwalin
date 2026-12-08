import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';

export interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

export interface FirebasePublicConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  firestoreDatabaseId?: string;
}

let cachedPublicConfig: FirebasePublicConfig | null = null;

export function getFirebasePublicConfig(): FirebasePublicConfig | null {
  if (cachedPublicConfig) return cachedPublicConfig;

  const envApiKey =
    process.env.FIREBASE_API_KEY?.trim() || process.env.VITE_FIREBASE_API_KEY?.trim();
  const envProjectId =
    process.env.FIREBASE_PROJECT_ID?.trim() || process.env.VITE_FIREBASE_PROJECT_ID?.trim();
  const envAppId =
    process.env.FIREBASE_APP_ID?.trim() || process.env.VITE_FIREBASE_APP_ID?.trim();

  if (envApiKey && envProjectId && envAppId) {
    cachedPublicConfig = {
      apiKey: envApiKey,
      authDomain:
        process.env.FIREBASE_AUTH_DOMAIN?.trim() ||
        process.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() ||
        `${envProjectId}.firebaseapp.com`,
      projectId: envProjectId,
      storageBucket:
        process.env.FIREBASE_STORAGE_BUCKET?.trim() ||
        process.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() ||
        `${envProjectId}.firebasestorage.app`,
      messagingSenderId:
        process.env.FIREBASE_MESSAGING_SENDER_ID?.trim() ||
        process.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() ||
        '',
      appId: envAppId,
      firestoreDatabaseId:
        process.env.FIREBASE_DATABASE_ID?.trim() ||
        process.env.VITE_FIREBASE_DATABASE_ID?.trim() ||
        '',
    };
    return cachedPublicConfig;
  }

  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const raw = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<FirebasePublicConfig>;
    if (!parsed.apiKey || !parsed.projectId || !parsed.appId) {
      return null;
    }
    cachedPublicConfig = {
      apiKey: parsed.apiKey,
      authDomain: parsed.authDomain || `${parsed.projectId}.firebaseapp.com`,
      projectId: parsed.projectId,
      storageBucket: parsed.storageBucket || `${parsed.projectId}.firebasestorage.app`,
      messagingSenderId: parsed.messagingSenderId || '',
      appId: parsed.appId,
      firestoreDatabaseId: parsed.firestoreDatabaseId || '',
    };
    return cachedPublicConfig;
  } catch {
    return null;
  }
}

function getFirebaseApiKey(): string {
  const cfg = getFirebasePublicConfig();
  if (!cfg?.apiKey) {
    throw new Error('Firebase apiKey is not configured on server');
  }
  return cfg.apiKey;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<AuthenticatedUser | null> {
  if (!idToken || typeof idToken !== 'string' || idToken.length > 8192) {
    return null;
  }

  try {
    const apiKey = getFirebaseApiKey();
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );

    if (!res.ok) {
      return null;
    }

    const data = (await res.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
      }>;
    };

    const user = data.users?.[0];
    if (!user?.localId || !user?.email) {
      return null;
    }

    return {
      uid: user.localId,
      email: user.email,
      emailVerified: Boolean(user.emailVerified),
    };
  } catch {
    return null;
  }
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const tokenHeader = req.headers['x-firebase-id-token'];
  const authHeader = req.headers.authorization;
  const idToken =
    typeof tokenHeader === 'string'
      ? tokenHeader.trim()
      : typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';

  if (!idToken) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const verified = await verifyFirebaseIdToken(idToken);
  if (!verified || !verified.emailVerified) {
    res.status(401).json({ error: 'Invalid or unverified user token' });
    return;
  }

  req.user = verified;
  next();
}
