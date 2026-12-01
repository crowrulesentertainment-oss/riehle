# Riehle Family Hub 3.0

The Riehle Family 3.0 private family platform, built as a modular multi-page HTML/CSS/JavaScript experience for the existing Riehle Family Supabase project.

## Safety and migration
- This version is developed on the `rebuild-v2` branch under `/v2/`.
- The existing root website and all existing database records remain intact.
- Keeps the existing Riehle Family Supabase project, publishable key, Auth, public tables and Row Level Security for identity and family records.\n- Family photos, videos, audio and documents uploaded through v2 are stored in the private CrowRules Entertainment Supabase `riehle-family-media` bucket using the `riehle-family-media` Edge Function.\n- The Edge Function validates the existing Riehle Family access token and active family membership before issuing a signed upload or playback URL.\n- Existing files in legacy Riehle Family Storage buckets remain readable and are not moved or deleted. New media paths use a `crmedia-` marker to distinguish CrowRules-hosted objects.
- No schema changes, table drops, account migrations, or service-role credentials are included.
- `index.html` is the public welcome/login portal. `hub.html` and `pages/*.html` are private, separate category pages.
- The existing legacy application remains in the repository for rollback and feature-by-feature verification.

## Pages
Home, Family Directory, Calendar & Celebrations, Household, Goals & Achievements, Memories & Media, Heritage & Genealogy, Oral History Studio, Digital Museum, Communication, Adult Finance, Travel & Recreation, Pets, Education & Knowledge, Emergency Center, Care & Wellness, Vehicles, Community & Giving, Administration.

## Notes
This first migration layer uses a shared module renderer and a strict table allowlist. All data access is performed as the signed-in user and remains subject to the live project's RLS. The family finance and care pages additionally gate the UI to adult/admin roles; the database policies remain authoritative.

Before replacing the production homepage, test every role, invitation, module insert/list/delete path, storage access, and mobile layout against the existing project. Do not run the reference SQL files as migrations.


## Expanded family experience
Dedicated pages now include Daily & Weekly Planner, Personal Journal, 2027 Resolutions, CrowRules Entertainment Workspace, Weekly Meal Planner, Grocery Center and Time & Weather. The existing family modules remain available. Themes include Pacific Northwest, Futuristic Tacoma, Cinematic Ravens, Christmas, Halloween, Thanksgiving, Spring, Summer, Winter and automatic seasonal selection. Planner and journal pages use existing live tables; no schema migrations or service-role credentials are required for these additions.


## Riehle Family Hub 3.0 — December 2026

The private family home has been upgraded to a responsive command-center dashboard while retaining the existing v2 module pages, Supabase project, authentication, family records and Row Level Security. The home dashboard now invokes its live count loader when the stat cards are present, offers a manual refresh action, and shows an explicit error when a count cannot be retrieved. The home page provides direct access to the existing family-life, planning, school, archive, heritage, care and CrowRules workspaces.

The service-worker cache has been versioned to v3 so browsers do not keep serving the previous dashboard assets. The installed app now opens the private hub after authentication.

### 3.0 audit notes

- Existing public database tables inspected through the connected Riehle Family Supabase project were reported with RLS enabled.
- Supabase security advisor: leaked-password protection is disabled; enable it in Supabase Auth password/security settings.
- Supabase security advisor: `lookup_family_exhibit_share(text)` is callable by `anon` as a SECURITY DEFINER function. Inspection shows it validates a 64-character SHA-256 token hash, only returns published exhibits, checks revocation/expiry/view limits, and increments the view count. This appears to be the intentional public exhibit-sharing endpoint; retain only if public token-based exhibits are desired, and keep its implementation tightly reviewed.
- Supabase performance advisor reported 111 foreign-key indexes missing, 35 groups of multiple permissive RLS policies and one duplicate index. These are database-maintenance findings, not safe to auto-change as part of a front-end release. Review policies and indexes against actual query plans and intended permissions before consolidation.
- No production database tables, records, accounts, policies or storage buckets were changed for this release.

### Verification

The updated app JavaScript passed a parser check. The dashboard count-loader condition and manual refresh export were verified in the committed source. All 29 page links on the new home dashboard matched files in the repository. GitHub Pages deployment still needs to complete before the live browser view can be confirmed.
