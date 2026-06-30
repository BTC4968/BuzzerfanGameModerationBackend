export type OAuthExchangePlatform = 'FACEBOOK' | 'INSTAGRAM' | 'LINKEDIN' | 'REDDIT';

export interface OAuthExchangeBody {
  platform?: OAuthExchangePlatform;
  code?: string;
  redirectUri?: string;
  codeVerifier?: string;
}

export interface NormalisedToken {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  // Optional identity resolved server-side for providers whose profile API
  // blocks browser (CORS) calls, e.g. LinkedIn. Left undefined for providers
  // the client can read directly (e.g. Facebook Graph).
  accountId?: string;
  accountName?: string;
}
