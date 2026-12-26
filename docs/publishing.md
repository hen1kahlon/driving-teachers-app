# פרסום ברשתות (stage 3ד)

Flow: the teacher connects accounts at `/social` (one login for Facebook+Instagram, one for YouTube, one for TikTok) → approves a video → on the video page picks accounts, writes the post text and picks a time → `/api/publish/run` (called every minute by the worker, or Vercel Cron on a plan that allows it) sends what is due. Nothing is sent without the teacher scheduling it; the video must be approved; a post can be cancelled until it starts.

Security: tokens are encrypted with the teacher's own key (`social_access` / `social_refresh` contexts), the browser cannot read them (column grants), posts are created by the server only, the OAuth `state` is signed, ties the return to the teacher and provider, and expires after 10 minutes. The publisher route needs `CRON_SECRET`.

**Renewing the permission** (`src/lib/social/refresh.ts`): YouTube and TikTok access tokens are short-lived, so just before sending, a token with less than 10 minutes left is renewed. TikTok replaces the refresh token every time, and the new one is stored. `invalid_grant` means the teacher must connect again; any other fault is treated as temporary, the post fails before anything was sent and can be scheduled again. Page tokens of Meta have no end date.

**Status: not yet run against the real networks.** The adapters are tested with simulated answers only; they need the developer apps below. Expect small fixes on the first real run.

## What each network needs (Hen, or each teacher's school owner, once)
- **Meta (Facebook + Instagram):** a Meta developer app with Facebook Login; permissions `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `instagram_basic`, `instagram_content_publish`. Instagram must be a professional account linked to a Facebook Page. For other teachers to connect, the app needs App Review and Business Verification. Redirect: `APP_URL/connect/meta/callback`.
- **Google (YouTube):** a Google Cloud project, YouTube Data API v3, OAuth client; scopes `youtube.upload`, `youtube.readonly`. Until the project passes YouTube's compliance audit, uploaded videos are forced to private, and the default quota allows about 100 uploads a day. Redirect: `APP_URL/connect/google/callback`.
- **TikTok:** a TikTok for Developers app with Login Kit and Content Posting API (Direct Post). Until the app passes TikTok's audit, every post is private (`SELF_ONLY`) and only 5 users can post per day; posts made before the audit stay private afterwards. Redirect: `APP_URL/connect/tiktok/callback`.

Environment variables (web app): `APP_URL`, `CRON_SECRET`, `OAUTH_STATE_KEY`, `META_APP_ID`, `META_APP_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`. The worker also needs `APP_URL` and `CRON_SECRET`.

Not yet: retry of failed posts, per-network caption rules, sponsored posts (Meta Ads), Google Business Profile posts.
