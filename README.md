# Standby Circle (funnel site)

Static pages plus Cloudflare Pages Functions for the Standby Circle sales funnel.
Staging is informational and is kept out of search indexes. Do not put live
credentials in this repository.

- `site/public` static pages
- `site/functions` API routes and the Stripe webhook
- `site/schema.sql` D1 schema

See [Contributing](CONTRIBUTING.md) for the local quickstart, test scope, and
owner handoff.

## Staging scope

Staging links to the free Ask Pack on Payhip; its PDF is not in the repository
or the public output. The draft kit stays out of the public output. Checkout,
offers, email signup, guided AI and subscriptions are unavailable on this site.
Draft files are not private storage. Existing email opt-out links remain separate
from signup.

### Seed kit PDFs during a rebuild

The temporary staging file-loader route has been retired. Seed approved PDFs
through D1 administration, not through a Pages URL. For a local rebuild, run the
[quickstart](CONTRIBUTING.md#run-staging-locally) first to initialize the disposable
`DB` binding. In a second terminal, set `repo` to your checkout and `sandbox` to
the local project path printed by the quickstart. Do not use production data.
The seed script accepts `core-standard` and `core-large`. The generated SQL
contains the PDF bytes: keep it private and out of this repository.

```sh
repo=/absolute/path/to/standby-circle
sandbox=/absolute/path/printed/by/the/quickstart
(
  set -e
  umask 077
  seed_sql=$(mktemp "${TMPDIR:-/tmp}/standby-circle-seed.XXXXXX")
  trap 'rm -f -- "$seed_sql"' EXIT
  python3 "$repo/scripts/seed-kit-pdf.py" core-standard /path/to/approved.pdf > "$seed_sql"
  cd "$sandbox"
  npx --yes wrangler@4.176.0 d1 execute DB --local --file "$seed_sql"
  npx --yes wrangler@4.176.0 d1 execute DB --local \
    --command="SELECT name, length(data) AS bytes FROM files WHERE name='core-standard'"
)
```

Check the byte count against the approved file. The command deletes the
temporary SQL.
Only the deployment owner should repeat the verified procedure against the
intended deployment database. This does not publish the PDFs or enable checkout.
