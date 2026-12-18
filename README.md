# Standby Circle (funnel site)

Static pages plus Cloudflare Pages Functions for the Standby Circle sales funnel.
Test mode only. Staging is noindex. No live keys live in this repo.

- `site/public` static pages
- `site/functions` API routes and the Stripe webhook
- `site/launch-seo` files that are only copied in at go-live

Run the static link and asset check locally: `python3 scripts/check-static-links.py`.

## Staging scope

Staging is informational. The draft kit and candidate Ask Pack asset are not
in the public output. Checkout, offers, email signup, guided AI and subscriptions
are unavailable. Draft files are not private storage. Existing email opt-out
links remain separate from signup.

### Seed kit PDFs during a rebuild

The temporary staging file-loader route has been retired. Seed approved PDFs
through D1 administration, not through a Pages URL. Start with an initialized
local D1 database. Use `scripts/seed-kit-pdf.py` to generate a SQL file outside
this repository; it accepts the `core-standard` and `core-large` record names.
Keep that SQL private: it contains the PDF bytes.

```sh
umask 077
python3 scripts/seed-kit-pdf.py core-standard /path/to/approved.pdf > /tmp/standby-core-standard.sql
npx wrangler d1 execute YOUR_D1_BINDING --local --file=/tmp/standby-core-standard.sql
npx wrangler d1 execute YOUR_D1_BINDING --local --command="SELECT name, length(data) AS bytes FROM files WHERE name='core-standard'"
```

Check the byte count against the approved file, then discard the temporary SQL.
Only the deployment owner should repeat the verified procedure against the
intended deployment database. This does not publish the PDFs or enable checkout.
