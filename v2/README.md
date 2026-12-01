# Riehle Family Hub 2.0

A new modular multi-page HTML/CSS/JavaScript experience for the existing Riehle Family Supabase project.

## Safety and migration
- This version is developed on the `rebuild-v2` branch under `/v2/`.
- The existing root website and all existing database records remain intact.
- Uses the existing Supabase project, publishable key, Auth, Edge Function, public tables and Row Level Security.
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
