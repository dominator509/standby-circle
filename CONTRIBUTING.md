# Contributing to Standby Circle

## Run staging locally

For the pinned Wrangler version, use Node.js 22 (22.19.0 or later), npm, Python 3,
and a shell with `curl`. The public site is in `site/public`, the Pages Functions
are in `site/functions`, and `site/schema.sql` initializes the local D1 database.
No Cloudflare account or provider keys are needed for local checks.

From the repository root, copy the deployable files into a disposable directory.
The copy keeps your working files and any local credentials out of the run. This
binds `DB` to fresh Wrangler local storage with a fixture-only database ID. Do
not replace it with a real Cloudflare database ID.

```sh
sandbox=$(mktemp -d "${TMPDIR:-/tmp}/standby-circle.XXXXXX")
cp -R site/public site/functions site/schema.sql "$sandbox/"
printf 'Local project: %s\n' "$sandbox"
cd "$sandbox"
cat > wrangler.toml <<'TOML'
name = "standby-circle-contributor-local"
compatibility_date = "2026-12-02"
pages_build_output_dir = "./public"

[[d1_databases]]
binding = "DB"
database_name = "standby-circle-contributor-local"
database_id = "00000000-0000-4000-8000-000000000001"
TOML
export WRANGLER_SEND_METRICS=false
npx --yes wrangler@4.176.0 d1 execute DB --local --file schema.sql
npx --yes wrangler@4.176.0 pages dev public --ip 127.0.0.1 --port 8788
```

Open <http://127.0.0.1:8788/>. In another terminal, check the Ask Pack handoff to
Payhip and one disabled API route:

```sh
curl -fsS http://127.0.0.1:8788/free-sample
curl -sSi -X POST http://127.0.0.1:8788/api/subscribe
```

The first response has a Payhip listing link, with no local form or PDF. The
second is `404 Not Found`.
For changes to the source checkout, stop Wrangler and start a fresh copy. Stop
with Ctrl+C when you finish, then discard the temporary directory printed at
startup. If the port is already in use, choose another loopback port and use
it in the two checks.

## Run the checks

From the repository root. Use Node.js 20 if you want to match hosted CI:

```sh
python3 scripts/check-static-links.py
node --experimental-default-type=module --test site/tests/containment.test.mjs
```

CI also checks function syntax, staging `noindex` and the crawler block, and
secret patterns. The link checker checks literal local links and assets. The
16 request tests use mocked or trapped bindings to check the disabled routes
and the existing opt-out path. Hosted CI does not start Wrangler or exercise a
D1 database. The loopback smoke check above tests the Pages router separately.

Use Node's built-in test runner, fake provider responses, and small synthetic
fixtures for code tests. Use `curl` or a browser against the loopback Pages server
and `wrangler d1 execute --local` in the disposable directory for local routing
and storage checks. Use fictional addresses such as `person@example.invalid`.
Do not load real customer records, copy production data, set real provider
secrets, send email, create payments, or use remote Wrangler commands. The
quickstart deliberately has no Stripe, Resend, or AI bindings.

## Keep the staging boundary

- Upsells, email capture, guided AI, and subscriptions stay off at both the page
  and API level. Existing unsubscribe links still allow people to opt out; they
  do not enable signup.
- Core-kit checkout stays unavailable, and the draft stays out of the deployed
  output. The free Ask Pack stays on its approved Payhip listing. Do not add the
  Ask Pack PDF, draft sales pages, or staging-only data to the deployed output.
- Keep `noindex` and the staging `robots.txt` block. Neither is an access control
  or permission to publish draft files.

## Open one PR at a time

Work in a fork of this repository. Open only one PR at a time. Before opening
the next one, wait until the preceding PR is merged or closed and check the new
diff against current upstream `main`. Keep each PR to one reviewable change.
Say what changed and which local checks you ran. The owner reviews each PR
before it is merged. Contributor work does not require collaborator access
and does not include a deploy or a change to any live account.

## Owner handoff before launch

Dominic owns the deployment and launch decision. Contributors can document
checks and hand off what remains. The owner must:

- Confirm live Cloudflare Pages/D1, Stripe and Resend configuration in the right
  accounts, with secrets kept out of the repository.
- Verify backups and a restore procedure before changing the deployed data.
- Set up monitoring and alerts, and confirm who responds to them.
- Confirm the support contact and who handles customer requests.
- Identify the last known good deployment and verify the rollback steps,
  including any data or configuration changes that a code rollback won't undo.
- Approve the exact public assets, enabled scope, and any change to indexing
  before launch. Keep staging restrictions in place until then.

For a local, approved PDF rebuild, see [Seed kit PDFs during a rebuild](README.md#seed-kit-pdfs-during-a-rebuild).
