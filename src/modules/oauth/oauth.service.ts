import { AppError, ValidationError } from '../../common/errors';
import {
  NormalisedToken,
  OAuthExchangeBody,
} from './oauth.model';

/**
 * Server-side OAuth code-for-token exchange. Lives on the backend so the client
 * secret never reaches the browser bundle. The frontend posts the authorization
 * code from the provider redirect and gets back a normalised access token.
 *
 * Environment variables required (set in the Vercel project):
 *   FB_APP_ID, FB_APP_SECRET           shared between Facebook + Instagram
 *   LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET
 *   REDDIT_CLIENT_ID, REDDIT_CLIENT_SECRET
 */
export async function exchangeOAuthCode(body: OAuthExchangeBody): Promise<NormalisedToken> {
  const { platform, code, redirectUri, codeVerifier } = body;

  if (!platform || !code || !redirectUri) {
    throw new ValidationError('Missing required fields: platform, code, redirectUri.');
  }

  switch (platform) {
    case 'FACEBOOK':
    case 'INSTAGRAM':
      return exchangeMeta(code, redirectUri);
    case 'LINKEDIN':
      return exchangeLinkedin(code, redirectUri);
    case 'REDDIT':
      return exchangeReddit(code, redirectUri, codeVerifier);
    default:
      throw new ValidationError(`Unsupported platform: ${platform as string}.`);
  }
}

async function exchangeMeta(code: string, redirectUri: string): Promise<NormalisedToken> {
  const appId = requireEnv('FB_APP_ID');
  const appSecret = requireEnv('FB_APP_SECRET');
  const params = new URLSearchParams({
    client_id: appId,
    client_secret: appSecret,
    redirect_uri: redirectUri,
    code,
  });
  const url = `https://graph.facebook.com/v21.0/oauth/access_token?${params.toString()}`;
  const response = await fetch(url, { method: 'GET' });
  const payload = (await response.json()) as {
    access_token?: string;
    token_type?: string;
    expires_in?: number;
    error?: { message?: string };
  };
  if (!response.ok || payload.error !== undefined || payload.access_token === undefined) {
    throw new AppError(
      502,
      payload.error?.message ?? `Meta token exchange failed (HTTP ${response.status}).`,
    );
  }
  return {
    accessToken: payload.access_token,
    tokenType: payload.token_type ?? 'Bearer',
    expiresIn: payload.expires_in ?? 0,
  };
}

async function exchangeLinkedin(code: string, redirectUri: string): Promise<NormalisedToken> {
  const clientId = requireEnv('LINKEDIN_CLIENT_ID');
  const clientSecret = requireEnv('LINKEDIN_CLIENT_SECRET');
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    client_id: clientId,
    client_secret: clientSecret,
  });
  const response = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const payload = (await response.json()) as {
    access_token?: string;
    token_type?: string;
    expires_in?: number;
    error_description?: string;
  };
  if (!response.ok || payload.access_token === undefined) {
    throw new AppError(
      502,
      payload.error_description ?? `LinkedIn token exchange failed (HTTP ${response.status}).`,
    );
  }
  // LinkedIn's API blocks browser (CORS) calls, so resolve the member identity
  // here rather than from the client. Best-effort: a userinfo hiccup must not
  // fail an otherwise-valid connect, so the token still returns without it.
  const profile = await fetchLinkedinProfile(payload.access_token);
  return {
    accessToken: payload.access_token,
    tokenType: payload.token_type ?? 'Bearer',
    expiresIn: payload.expires_in ?? 0,
    accountId: profile?.sub,
    accountName: profile?.name,
  };
}

async function fetchLinkedinProfile(
  accessToken: string,
): Promise<{ sub?: string; name?: string } | null> {
  try {
    const response = await fetch('https://api.linkedin.com/v2/userinfo', {
      headers: { authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) {
      return null;
    }
    return (await response.json()) as { sub?: string; name?: string };
  } catch {
    return null;
  }
}

async function exchangeReddit(
  code: string,
  redirectUri: string,
  codeVerifier: string | undefined,
): Promise<NormalisedToken> {
  const clientId = requireEnv('REDDIT_CLIENT_ID');
  const clientSecret = requireEnv('REDDIT_CLIENT_SECRET');
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
  });
  if (codeVerifier !== undefined) {
    body.set('code_verifier', codeVerifier);
  }
  const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const response = await fetch('https://www.reddit.com/api/v1/access_token', {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      authorization: `Basic ${basicAuth}`,
      'user-agent': 'buzzer-publishing/0.1 by /u/No_Finding_2029',
    },
    body: body.toString(),
  });
  const payload = (await response.json()) as {
    access_token?: string;
    token_type?: string;
    expires_in?: number;
    error?: string;
  };
  if (!response.ok || payload.access_token === undefined) {
    throw new AppError(
      502,
      payload.error ?? `Reddit token exchange failed (HTTP ${response.status}).`,
    );
  }
  return {
    accessToken: payload.access_token,
    tokenType: payload.token_type ?? 'Bearer',
    expiresIn: payload.expires_in ?? 0,
  };
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new AppError(500, `Missing required environment variable: ${name}`);
  }
  return value;
}
