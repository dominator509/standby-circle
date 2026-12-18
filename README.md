# Standby Circle (funnel site)

Static pages plus Cloudflare Pages Functions for the Standby Circle sales funnel.
Test mode only. Staging is noindex. No live keys live in this repo.

- `site/public` static pages
- `site/functions` API routes and the Stripe webhook
- `site/launch-seo` files that are only copied in at go-live

Run the static link and asset check locally: `python3 scripts/check-static-links.py`.
