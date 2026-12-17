/**
 * Narrow Cloudflare binding types for the future vinext build.
 * Generated Wrangler types should replace this hand-written declaration
 * when the project migrates to Cloudflare Vite/vinext.
 */
declare module 'cloudflare:workers' {
  export const env: {
    FACTSPORT_ENVIRONMENT: string;
    FACTSPORT_STAGING_TOKEN?: string;
    FACTSPORT_MATCHES_BACKEND?: string;
    FACTSPORT_MATCH_DETAIL_BACKEND?: string;
    FACTSPORT_MEDIA_COMMUNITY_BACKEND?: string;
    FACTSPORT_MEDIA_COMMUNITY_WRITES?: string;
    FACTSPORT_MEDIA_CHAT_WRITES?: string;
    FACTSPORT_MEDIA_VISITOR_SECRET?: string;
    FACTSPORT_MEDIA_NETWORK_PEPPER?: string;
    FACTSPORT_MEDIA_TURNSTILE_SECRET?: string;
    FACTSPORT_MEDIA_TURNSTILE_SITE_KEY?: string;
    FACTSPORT_COMMUNITY_HYPERDRIVE?: { connectionString: string };
    FACTSPORT_FAST_LIVE_BACKEND?: string;
    FACTSPORT_LIVE_FANOUT_BACKEND?: string;
    FACTSPORT_LIVE_MATCH_ROOMS?: {
      idFromName(name: string): unknown;
      get(id: any): { fetch(request: Request): Promise<Response> };
    };
    FACTSPORT_COMPETITIONS_BACKEND?: string;
    FACTSPORT_HOMEPAGE_BACKEND?: string;
    FACTSPORT_PREDICTION_SETTINGS_BACKEND?: string;
    FACTSPORT_PREDICTION_SUBMISSION_READY?: string;
    FACTSPORT_PRIVATE_PRODUCT_HOST?: string;
    FACTSPORT_PREDICTION_RATE_LIMIT_SECRET?: string;
    FACTSPORT_HYPERDRIVE: { connectionString: string };
    FACTSPORT_MEDIA_BUCKET: {
      head(key: string): Promise<unknown | null>;
      get(key: string): Promise<unknown | null>;
      put(key: string, value: ArrayBuffer | string, options?: object): Promise<unknown>;
      delete(key: string): Promise<void>;
    };
  };
}
