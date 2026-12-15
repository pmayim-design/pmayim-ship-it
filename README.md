# AI SHORT FILM STUDIO — Cloud Starter

A cloud-ready starter web application for AI short-film production.

## Included integrations

- **Meta Model API / Muse Image** — generates still images using `muse-image-1.0`; Meta Model API also supports Muse Spark text reasoning for screenplay and prompt assistance.\n- **OpenAI Images API** — optional image-generation fallback.
- **Google Gemini Omni** — image-to-video via `@google/genai` Interactions API. The example model is `gemini-omni-1.1-eap`; this is an Early Access Program model and requires account eligibility.
- **Runway API** — image-to-video via `@runwayml/sdk`.

Provider support and model availability depend on account, region, billing, and current provider terms. The starter does not guarantee access simply because a key exists.

## Run locally

Requirements: Node.js 20+

```bash
npm install
cp .env.example .env
# Add provider keys to .env (never commit this file)
npm start
```

Open http://localhost:8080

## Cloud deployment

Deploy as a Node.js web service on a cloud platform that supports:
- Node.js 20+
- HTTPS
- Environment secrets
- Persistent volume OR object storage for generated media

Set the environment variables from `.env.example` in the platform's Secret/Environment settings. For Meta, create a Meta Model API key and set `META_MODEL_API_KEY`. Do not upload `.env` or expose keys to browser code.

For a production deployment, configure a persistent object storage bucket (S3-compatible or Google Cloud Storage) and replace local `storage/` writes with signed upload URLs. Add authentication, per-user quotas, a durable job queue (Redis/BullMQ), a database, rate limiting, malware/content checks, and billing controls before public launch.

## API routes

- `GET /api/health`\n- `GET /api/meta/models` (live Meta API/model-catalog connectivity test)\n- `POST /api/meta/chat` (Muse Spark screenplay/prompt assistance)\n- `POST /api/meta/image/generate` (Muse Image generation)
- `GET /api/config/status`
- `POST /api/image/generate`
- `POST /api/video/generate`
- `GET /api/jobs/:id`

## Important limitations in this starter

- Jobs are held in process memory. Restarting/redeploying the server loses job status.
- Files are written to local disk. Ephemeral cloud filesystems may delete them on restart.
- No user accounts, multi-tenant isolation, database, persistent queue, or payment/credit system yet.
- No direct video editor or final movie assembly yet.
- Meta Muse Video is not exposed as a generally available video-generation endpoint in the current Meta Model API model catalog; use a video provider such as Runway or Google where account access exists. Meta Muse Image is supported for image generation.\n- The Google Omni integration is EAP and may be unavailable for some accounts.
- The OpenAI and Runway calls are real API calls when valid keys and account access are configured; no test generation is run during setup.

## Deployment checklist

1. Create provider API keys and confirm billing/access.
2. Add keys as server-side secrets.
3. Attach persistent storage or configure object storage.
4. Add authentication and rate limits.
5. Deploy and verify `/api/health`.
6. Run a low-cost image test and a short video test.
7. Review provider pricing and set usage limits before bulk scene generation.
