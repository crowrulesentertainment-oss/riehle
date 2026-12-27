# Riehle Family Hub 4.4 — Phase 30 Reminder Reliability

A private, responsive family platform under `/v2/`, built with HTML, CSS and JavaScript on the existing Riehle Family Supabase project.

## Current platform

- 24 registered workspaces, plus the existing specialized chores, shoutouts, points, rewards, search and admin handlers.
- 64 create-first forms across 58 distinct live Supabase tables.
- Shared module rendering with role-aware read-only behavior for adult-managed collections.
- Phase 8 Communication Center: live family message board, private one-to-one conversations, family polls with one-vote-per-member and vote updates, and self-managed member biographies.
- Phase 30 Reminders & Briefings workspace: family smart-reminder management, private notification history, personal notification-preference visibility, scheduled in-app reminder dispatch and weekly family briefings.
- Communication updates use existing RLS-protected tables; no new database schema or grants are required.
- Family Directory, Calendar & Celebrations, Household, Goals & Achievements, Groceries, Meals, Memories & Media, Heritage & Genealogy, Oral History, Digital Museum, Communication, Adult Finance, Travel, Pets, Education & Knowledge, Emergency, Care & Wellness, Vehicles, Community & Giving, CrowRules Workspace, Daily Planner and Personal Journal.
- 31 workspace links from the private hub.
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
- No production table, record, account, RLS policy, grant, Auth setting, Edge Function or storage bucket is changed by this branch. The Phase 30 SQL is a review reference only; it is not applied to the connected project.
- Do not run the reference SQL files as migrations.
- The current upgrade is in a reviewed pull request and is not promoted to the live GitHub Pages site until the release gates pass.

## Verification

Read-only inspection of the connected Supabase project confirmed 102 public tables, all with RLS enabled. The configured form tables, columns, automatic insert fields, upload metadata, relation labels, required columns and select options were checked against the live schema.

GitHub Actions validates JavaScript syntax, module registration, local V2 links/assets, the PWA manifest and the service worker. Real browser checks are still required for Owner/Admin/Adult/Member sign-in and permissions, private media upload/download, and PWA offline/update behavior.

## Security review

The current Supabase Security Advisor findings are documented in [UPGRADE-4.2-AUDIT.md](./UPGRADE-4.2-AUDIT.md). They include the trigger-only `award_points_for_chore_completion()` SECURITY DEFINER grant review, the intentional token-protected public exhibit-sharing function, duplicate permissive-policy warnings, missing foreign-key indexes, unused/duplicate indexes, and disabled leaked-password protection. These require separate reviewed database changes; they were not modified in this frontend upgrade.


## Phase 30 — scheduled notifications and privacy

- Adds a dedicated V2 reminders workspace. Reminder creation is adult-role UI restricted; reminder visibility and notification history remain governed by the existing per-family RLS policies.
- Adds a Supabase Edge Function that queues in-app notifications for due, incomplete smart reminders and a weekly briefing for the next seven days. Notification creation is idempotent through a stable unique key per family/member/source.
- A GitHub Actions hourly schedule invokes the function using a repository cron secret. The function uses its own Supabase service-role secret; no service-role credential is committed to GitHub.
- The dispatcher respects the existing reminders, calendar, chore and care-task preferences and quiet hours. It creates in-app notifications only; it does not send email or browser push.
- The reference SQL adds the idempotency constraint and narrows emergency-contact reads to Owner/Admin/Adult. It must be reviewed and applied through an isolated database migration before deploying the function.
- Deployment requires the Supabase Edge Function, Supabase function secrets `SUPABASE_SERVICE_ROLE_KEY` and `FAMILY_NOTIFICATION_CRON_SECRET`, GitHub repository secrets `SUPABASE_URL` and `FAMILY_NOTIFICATION_CRON_SECRET`, and the reviewed SQL change. None are configured or deployed by this PR.
