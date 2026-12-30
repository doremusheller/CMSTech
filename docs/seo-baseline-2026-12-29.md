# CMS Tech SEO Baseline — 2026-12-29 (pre-optimization)

## Purpose
Immutable reference snapshot of the site immediately before the free SEO cleanup priorities 1–3. This is a source-level diagnostic, **not** Google Search Console, PageSpeed, backlink, ranking, or organic-traffic measurement.

## Assessment scores (subjective, December 29, 2026)
- Overall: **61/100**
- Technical SEO: **70/100**
- On-page content and keywords: **58/100**
- Local SEO: **40/100**
- Trust and authority: **77/100**
- Site architecture: **68/100**
- Search-driven conversions: **55/100**

These are analyst judgments, not a third-party SEO score. Score changes must not be described as measured performance gains.

## GitHub baseline — doremusheller/CMSTech, main (blobs read before changes)
| File | Blob SHA | Observation |
| --- | --- | --- |
| index.html | `7e523edc2e5c9dcef66fadc4c935720695392f0f` | title "CMS Technical Optimization | Practical AI & Business Automation"; no canonical; no explicit Chicago service-area text |
| legal.html | `271044847282f9243585778a302d85b177b819d7` | canonical non-www; law firm workflows; no location-focused search copy |
| nonprofits.html | `74d997438f6dda9a4ea93d560385c393f5bd30ae` | canonical non-www; nonprofit CRM and reporting |
| operations.html | `8b5b01bb4b3bd1a2f37e12e076893ab4f01f47e6` | canonical non-www; Microsoft 365 automation and CMS Ledger demo |
| teams.html | `4038bfe4c578e907cf0c9475a8e9bdc94f2755ca` | no canonical |
| strategy.html | `a7dba37f138f6caf3f6fad7c527319f80dde3f5a` | no canonical |
| design.html | `04dd9315c07a48c13959cf21665311c6a69d1cf5` | no canonical |
| contact.html | `4ab05eab6f3b45f98a6340399cf953edd34e552e` | no canonical; generic search description |
| about.html | `2d54e34fac6e8687dd632b875c52bb491eea31d9` | no canonical |
| success.html | `d2956d0139eaba7d1a71b9f92a2afccb9603162c` | no canonical |
| sitemap.xml | `f52999bdc187d72e19e88dd0fe2614ce03d53001` | 8 URLs: home, strategy, design, teams, success, about, contact, privacy; missing legal, nonprofits, operations |
| robots.txt | `d85ef6b017712d0dbed660c7e4b9c6998f0e3b2c` | allows crawling; sitemap points to https://www.cmstech.ai/sitemap.xml |

## Key baseline gaps
1. Sitemap is incomplete: three newly created industry pages are missing.
2. Inconsistent preferred hostname: sitemap uses `www.cmstech.ai`, industry canonicals use `cmstech.ai`. The preferred host was not independently confirmed via network redirects.
3. Homepage and contact page lack useful Chicago-area service-location language.
4. Law, nonprofit and operations pages have clear business services but lack strong search-oriented subheadings and targeted, factual service terms.
5. No JSON-LD organization/service schema on inspected pages.
6. Search Console, GA4 traffic, actual rankings, conversions, Core Web Vitals, and Google Business Profile status **not available or verified**.

## Search-index observation
The public web retrieval available at baseline returned an approximately two-month-old version of https://www.cmstech.ai/, with an earlier homepage headline. This shows *that retrieval's index is stale*, not that the current live deployment failed or that Google is necessarily stale. Requests to alternate host and new industry URLs were not accessible via that retrieval tool; live redirect and indexing status remain unverified.

## Goal and comparison points
- Implement free priorities: (1) crawl/sitemap/canonicals, (2) truthful Chicago-area relevance, (3) commercially focused, readable service content.
- Next measurement should include Google Search Console indexing and search performance exports (date range, clicks, impressions, CTR, average position), GA4 conversions, and PageSpeed reports.
- Record actual comparison dates and data sources; never treat the diagnostic score as traffic evidence.

_Recorded from GitHub source on 2026-12-29 before the edits. Git history retains prior versions._
