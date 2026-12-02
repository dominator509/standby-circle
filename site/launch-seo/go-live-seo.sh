#!/bin/sh
# Run from site/ ONLY on owner's go. Makes the three public pages indexable, installs robots/sitemap/llms.txt,
# and removes the test strip text. Review `git diff` before deploying. Does not deploy anything itself.
set -e
for f in public/index.html public/free-sample.html public/live-alone-backup-plan.html; do
  sed -i 's|<meta name="robots" content="noindex, nofollow">|<meta name="robots" content="index, follow, max-image-preview:large">|' "$f"
done
cp launch-seo/robots.txt public/robots.txt
cp launch-seo/sitemap.xml public/sitemap.xml
cp launch-seo/llms.txt public/llms.txt
echo "Now: remove the .teststrip div from the three pages, point Stripe/Resend to live, set the production domain, then deploy."
