# Riehle Family Cleaning Schedule

A warm, cinematic, multi-page family chore and rewards platform.

## Pages
- `/` Family dashboard
- `/chores/` Chore center
- `/weekly/` Weekly assignments
- `/rewards/` Star wallet and reward shop
- `/family/` Family members and progress
- `/admin/` Household administration and approvals

## Run locally
Open `index.html` with a local static server (for example `python -m http.server 8000`). The app includes a local demo mode for preview. Local demo data is stored in this browser only and is not secure multi-user storage.

## Enable individual logins and shared family data
1. Create a Supabase project.
2. Run `supabase-schema.sql` in the Supabase SQL Editor.
3. Put the project URL and publishable/anon key in `assets/js/config.js`.
4. In Supabase Authentication, enable email/password sign-in and configure the site's redirect URLs.
5. Create the first account, then promote its `profiles.role` to `admin` in the SQL editor. Invite/add other family accounts through the app's admin panel.
6. Keep Row Level Security enabled. Never put a service-role key in this repository.

GitHub Pages: enable Pages for the `main` branch, root folder. Site URL: https://crowrulesentertainment-oss.github.io/riehle/
