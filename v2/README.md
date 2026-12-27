# Riehle Family Hub 4.3 — Phase 8 Communication

A private, responsive family platform under `/v2/`, built with HTML, CSS and JavaScript on the existing Riehle Family Supabase project.

## Current platform

- 23 registered workspaces, plus the existing specialized chores, shoutouts, points, rewards, search and admin handlers.
- 64 create-first forms across 58 distinct live Supabase tables.
- Shared module rendering with role-aware read-only behavior for adult-managed collections.
- Phase 8 Communication Center: live family message board, private one-to-one conversations, family polls with one-vote-per-member and vote updates, and self-managed member biographies.
- Communication updates use existing RLS-protected tables; no new database schema or grants are required.
- Family Directory, Calendar & Celebrations, Household, Goals & Achievements, Groceries, Meals, Memories & Media, Heritage & Genealogy, Oral History, Digital Museum, Communication, Adult Finance, Travel, Pets, Education & Knowledge, Emergency, Care & Wellness, Vehicles, Community & Giving, CrowRules Workspace, Daily Planner and Personal Journal.
- 30 workspace links from the private hub.
- PWA install manifest, local V2 browser configuration, local app icon, and offline page-shell caching.

## Safety and data access

- The existing Supabase project, Auth users, family records and Row Level Security remain in place.
- All browser database requests use the signed-in user's Supabase client. RLS remains the authoritative access boundary.
- Finance workspace access is limited in the UI to Owner, Admin and Adult roles. Personal health records are owner-scoped by the existing database policies.
- Emergency, property, vehicle, museum and shared care management controls are adult/admin-only where the existing policies require it; family read access remains subject to RLS.
- New generic workspace forms are create-first and non-destructive by default. Inline editing and delete controls are deferred until role-specific browser tests are complete. Existing planner and journal behavior is preserved.
- Private photos, video, audio and documents continue to use the existing family-media signing flow and private bucket.
- Legacy family-history tables remain available as a compatibility fallback; the current tree uses `family_history_people`, `family_history_relationships` and `family_history_events` first.
- Video shoutouts follow the live table constraints: 250 MiB maximum file size and 120 seconds maximum duration.
- No service-role key is included in browser code. The V2-local configuration contains only the public Supabase URL and publishable key.

## Migration and release safety

- The root website and legacy application remain in the repository for rollback and feature-by-feature verification.
- No production table, record, account, RLS policy, grant, Auth setting, Edge Function or storage bucket is changed by the 4.2 frontend branch.
- Do not run the reference SQL files as migrations.
- The current upgrade is in a reviewed pull request and is not promoted to the live GitHub Pages site until the release gates pass.

## Verification

Read-only inspection of the connected Supabase project confirmed 102 public tables, all with RLS enabled. The configured form tables, columns, automatic insert fields, upload metadata, relation labels, required columns and select options were checked against the live schema.

GitHub Actions validates JavaScript syntax, module registration, local V2 links/assets, the PWA manifest and the service worker. Real browser checks are still required for Owner/Admin/Adult/Member sign-in and permissions, private media upload/download, and PWA offline/update behavior.

## Security review

The current Supabase Security Advisor findings are documented in [UPGRADE-4.2-AUDIT.md](./UPGRADE-4.2-AUDIT.md). They include the trigger-only `award_points_for_chore_completion()` SECURITY DEFINER grant review, the intentional token-protected public exhibit-sharing function, duplicate permissive-policy warnings, missing foreign-key indexes, unused/duplicate indexes, and disabled leaked-password protection. These require separate reviewed database changes; they were not modified in this frontend upgrade.
