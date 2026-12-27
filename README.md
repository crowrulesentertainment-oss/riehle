# Riehle Family Hub — Phase 15

Private family organization platform built as a GitHub Pages static site with Supabase Auth, Postgres and Row Level Security.

## Project infrastructure

- GitHub repository: `crowrulesentertainment-oss/riehle`
- Supabase project: `knmumexvxpesodavpbtf`
- Supabase region: `us-east-2`
- Frontend: static HTML, CSS and JavaScript
- Client API key: Supabase publishable key only

## Phase 1 includes

- Email/password account creation and sign-in
- Family creation and owner membership
- Family-specific membership directory
- Invitation creation with a single-use, hashed token
- Invitation acceptance tied to the authenticated email address
- Family settings foundation
- Family announcements
- In-app notification foundation
- Family activity log
- Responsive elegant/traditional design and light/dark theme

Phase 2 adds shared chores and cleaning, chore assignments and completion history, meal planning, and a collaborative grocery list. Phase 3 adds a shared family calendar, family and personal goals/resolutions, and private or family-shared journal entries. Phase 4 adds family achievements and points, private photo memories, home management tasks, trip planning and pet profiles/care logs. Phase 5 adds personalized daily dashboards, assigned-task and goal summaries, today's meals and events, private private in-app personal reminders, unread family notifications and the shared family activity feed. Family announcements from owners/admins also create in-app notifications for the rest of the family. Phase 6 adds built-in US holiday countdowns, custom family birthdays/anniversaries/milestones, personal wish lists, and a shared traditions collection. Phase 7 adds private adult-only household budgets, expense and income tracking, bill due dates and payments, and shared savings goals. Phase 8 adds family chat with Realtime updates, shared notes, polls and voting, emergency contacts, a private document library, and a family directory. Phase 9 adds owner-private health appointments, medication and refill records, personal wellness logs, and shared practical caregiving tasks. Phase 10 adds family smart reminders assigned to everyone or one member, plus a seven-day daily briefing that combines reminders, family events, due chores and care tasks. Phase 11 adds a family progress report with selectable 7/30/90-day periods, chore completion counts, active chores, goal progress, achievements and points, family event counts, member contribution summaries and recent highlights. It excludes private journals, health records and household financial details. Phase 12 adds per-member private dashboard preferences, personal color themes, compact or comfortable spacing, optional profile-photo URL, customizable personal dashboard cards and favorite shortcuts. Each member's preferences are isolated by family and authenticated user using Row Level Security.
Phase 13 adds an installable Progressive Web App shell, mobile quick navigation, responsive touch-friendly layouts, per-member notification preferences, optional browser notifications for family reminders and calendar events, lead-time settings and quiet hours. Browser notifications are checked while the site is open; remote push delivery and scheduled background alerts are not configured.

## Files

- `index.html` — application shell
- `styles.css` — responsive visual system
- `app.js` — authentication, personal and family dashboards, chores, meals, groceries, calendar, goals, journals and Phase 4–5 interactions
- `config.js` — public Supabase URL and publishable key
- `database/phase1-schema-reference.sql` — reference snapshot of the database schema and access policies
- `database/phase1-security-reference.sql` — reference snapshot of the security hardening and column-level permissions
- `database/phase2-household-reference.sql` — Phase 2 chores, completion history, meals and grocery schema/policies
- `database/phase3-family-life-reference.sql` — Phase 3 calendar, goals, journals and privacy policies
- `database/phase4-family-life-reference.sql` — Phase 4 rewards, memories, home, trips and pet care schema
- `database/phase5-personal-dashboard-reference.sql` — Phase 5 personal reminders and privacy policies\n- `database/phase6-holidays-special-occasions-reference.sql` — Phase 6 special dates, wishlists and traditions
- `database/phase7-family-finance-reference.sql` — Phase 7 private budgets, transactions, bills and savings goals
- `database/phase8-family-communication-reference.sql` — Phase 8 family communication, polls, contacts, documents and storage policies
- `database/phase9-health-wellness-care-reference.sql` — Phase 9 private health records, wellness logs, caregiving tasks and RLS policies
- `database/phase9-health-wellness-care-reference.sql` — Phase 9 health, wellness and caregiving schema and RLS policies
- `database/phase10-family-smart-reminders-reference.sql` — Phase 10 family reminder schema, indexes and RLS policies\n- `database/phase12-family-personalization-reference.sql` — Phase 12 member preferences schema and RLS policies
- Phase 11 uses existing family data tables and adds no new database objects.

## Supabase setup

The Phase 1, Phase 2 and Phase 3 database objects were applied directly to the Riehle Family Supabase project and verified. The SQL reference snapshots are stored under `database/` for review. They are not registered as Supabase CLI migrations: the project already has eight historical migration records, so do not run `supabase db push` until a clean, ordered migration history is generated and reconciled.

The browser config contains a publishable key. Publishable keys are intentionally public; security is enforced through Supabase Auth, database grants and RLS. Never add a secret or service-role key to this repository.

## GitHub Pages

1. Merge the `phase-1-foundation` branch into `main` after review.
2. In GitHub repository Settings → Pages, select deployment from the `main` branch and root folder (or the repository's existing Pages workflow if configured).
3. Wait for the deployment.
4. Add the Pages URL to Supabase Authentication → URL Configuration:
   - Site URL: `https://crowrulesentertainment-oss.github.io/riehle/`
   - Redirect URL: `https://crowrulesentertainment-oss.github.io/riehle/**`
5. Verify the email confirmation template redirects back to the Pages URL.
6. Test sign-up, email confirmation, sign-in, family creation, announcements and invitations.

Do not disable email confirmation just to make the first sign-up test easier. The app handles confirmation-required sign-ups.

## Invitation flow

1. A family owner/admin creates an invitation for an email address.
2. The database stores only a SHA-256 hash of the random token.
3. The raw token is returned once and is shown as a private invitation URL.
4. The recipient signs in or registers using the invited email address.
5. Opening the invite link accepts the invitation; the database verifies email, expiry, revocation and single-use status.

The invite link is a bearer credential. Send it privately and do not post it publicly.

## Security notes

- RLS is enabled on all Phase 1, Phase 2 and Phase 3 public tables.
- Private journals, documents and financial details are planned for later phases.
- Member roles cannot be self-edited through the client.
- The family member list is visible only to active members of that family.
- Invitations are restricted to family administrators.
- Public repository contents must never include Supabase secret/service-role credentials.

## Current limitations

- Email delivery of invitations is not configured; the owner copies and sends the generated link.
- Supabase Auth email confirmation and redirect settings must be verified in the Dashboard.
- Phase 10 reminders and the seven-day briefing are in-app and refresh when the family dashboard loads; background delivery, push notifications and automated email scheduling are not configured.
- Production security review and a second-user invitation test are required before sharing with relatives.
\n\n## Phase 14 — Family Communication & Connection Center\n\nAdds member-to-member private messages, private photo and voice attachments, a shared family photo stream, birthdays on member profiles, and an activity stream combining recent announcements, events and family conversations. The `family_direct_messages` table uses participant-only Row Level Security; the private `family-communication` Storage bucket uses family membership and uploader-scoped upload policies. Family member birthday dates are stored on the existing member directory. Browser voice recording requires microphone permission and a secure context.\n\n\n## Family login access\n\nThe main family owner signs in with their email and password. Only the owner can create name-based invitations. Invited relatives open their private invitation link, create a password, and thereafter sign in using their assigned display name and password. Their internal Supabase Auth email identifier is generated by the system and is not used as a login credential. Account creation is performed by the `family-member-setup` Edge Function, which validates the one-time invitation before creating a confirmed account.\n\n\nAccess controls: self-service signup is not offered in the interface. The existing family cannot be recreated by a new account; the family-creation RPC now refuses creation once a family exists. The legacy email invitation RPC is also restricted to the family owner.\n

Phase 15 adds the Family Memories, Albums & Legacy Center: named albums, private photo and video archive (up to 100 MB per item), family timeline events and anniversaries, and written family-history stories attributed to relatives. Existing Phase 4 photo memories remain visible alongside the expanded archive. All new archive tables use family-member RLS; media stays in the existing private `family-memories` bucket and uses signed URLs. Supported video formats: MP4, WebM and MOV. Browser-based playback depends on the device's supported video codec.


## Phase 16 — Family Finance & Household Planning

Builds on the existing adult-only Phase 7 budget, transaction, bill and savings tools. Adds shared household expenses with equal split calculations (cent-accurate remainder allocation), adult member share settlement tracking, and a financial milestone history using the existing `family_financial_milestones` table. Shared expense and share tables are protected by adult-only RLS policies. This is a manual organizer; it does not connect to bank accounts, initiate payments, or provide financial advice.


## Phase 17 — Family Home & Property Management

Expanded Home Management with recurring maintenance schedules (monthly interval and next-due roll-forward), household asset/appliance inventory and warranty dates, and utility/provider records with monthly estimates and due days. Existing family_home_tasks remains the shared one-off repair, cleaning, seasonal project and safety task list. New tables family_home_maintenance, family_home_assets and family_home_utilities have RLS: all active family members can read, only owner/admin/adult roles can create, update or delete. Anonymous table grants are revoked. No bank login credentials or utility passwords should be stored.


Phase 17 schema reference: `database/phase17-family-home-property-reference.sql`.


## Phase 18 — Family Emergency Preparedness & Safety

Adds household emergency plans with primary and alternate evacuation routes, outdoor meeting points, out-of-area contacts and family instructions; emergency supply inventory with quantities, storage locations and expiration/replacement dates; and assigned household safety checklist tasks with completion tracking. Reuses the existing family emergency contacts section. Severe-weather guidance is static, not a live alert feed. New `family_emergency_plans`, `family_emergency_supplies` and `family_safety_checklist` tables use RLS: active family members can read; owners, admins and adults can manage. This is not an emergency dispatch service; call 911 for immediate danger.


## Phase 19 — Family Transportation & Vehicle Management

Adds a shared vehicle register with vehicle identity, registration and insurance expiry dates, insurance provider/policy reference, odometer, fuel type and primary/authorized family drivers. Adds per-vehicle maintenance schedules with due dates and odometer thresholds, plus fuel/charging, repair and expense logs with date, mileage, cost, quantity and vendor. Trip-readiness guidance and a registration/insurance date overview are included. New tables `family_vehicles`, `family_vehicle_maintenance` and `family_vehicle_logs` have RLS: active family members can read; owners, admins and adults can manage. Vehicle deletion cascades to its maintenance and log records. This is a manual organizer; it does not contact insurers, DMV offices or service providers.


## Phase 20 — Family Travel, Vacation & Outings Center

Adds trip planning with destination, trip type, dates, traveler count, budget and notes; itinerary entries for activities, hotels, reservations, transportation and travel notes; location links that open map searches; packing and preparation checklists with assignees and completion toggles; per-trip estimated costs and budget remainder; and a memory journal with optional links to shared photo albums. Adds `family_trips`, `family_trip_entries` and `family_trip_checklist` with RLS. Active family members can read; owners, admins and adults can create/manage trip plans and entries. Trip deletion cascades to itinerary and checklist rows. Map links use Google Maps search URLs; no booking or ticket purchase is performed and photo links are references rather than uploaded files.


## Phase 21 — Family Education, Learning & Personal Development

Adds member education profiles (institution, education type, level, program, instructor and dates), family learning goals with assignment and progress, and learning items for courses, reading, skills, certificates, assignments, study sessions and family learning activities. Items support providers, resource links, scheduled study times, due dates, progress and certificate issuer/date metadata. The education tables `family_education_profiles`, `family_learning_goals` and `family_learning_items` use Row Level Security and family membership checks. Members can create profiles for themselves; owner/admin/adult roles can manage profiles for other members. Members can create goals and learning items for themselves or the family; adult roles can assign to others. This is an organizer and progress tracker, not a school records system or accredited learning platform.


Phase 22 schema reference: `database/phase22-family-future-planning-reference.sql`.

## Phase 22 — Family Goals, Dreams & Future Planning Center

Adds shared and individual future plans for family dreams, bucket-list experiences, vision-board ideas, future projects and personal milestones. Plans support categories, descriptions, assignees, target dates, inspiration image URLs, progress and status. Future projects can be broken into dated, assigned checklist steps. A filtered plan board, progress counts, open-step list and completed milestone view help families turn aspirations into actions. Data is stored in `family_future_plans` and `family_future_project_steps`, with RLS policies requiring active family membership. Members can create plans for themselves or the family; owner/admin/adult roles can assign plans and steps to other members. Creators, assignees and adults can update eligible records; creators and adults can delete. Images are URL references, not uploaded media.


## Phase 23 — Family Traditions, Celebrations & Special Occasions Center

Adds a celebration calendar for birthdays (including member profile birthdays), anniversaries, holidays, reunions and annual events. Yearly recurring dates roll forward to their next occurrence. Family recipe entries store ingredients and instructions; gift planning supports recipient, linked occasion, budget, notes and status. Uses `family_celebrations` and `family_gift_plans` with family-membership RLS. Existing Phase 6 traditions and wish lists remain intact.


## Phase 24 — Family Pets & Animal Care Center

Expanded existing family pet profiles with optional photo URL, sex, weight, microchip ID and emergency care instructions. Adds pet health records (veterinary appointments, vaccinations and medication instructions), feeding/grooming/exercise schedules, pet supply inventory and pet expense logs. Existing pet profile and care log functionality remains. New tables use family-member RLS; records are tied to a pet in the same family. Shared supplies may be family-wide. This is an organizer, not a veterinary dosing or medical advice system.


## Phase 25 — Family Recreation, Hobbies & Entertainment Center

Adds shared family activity planning for movie nights, game nights, hobbies, sports, outdoor activities and local outings. Activities can be saved to a wish list, kept as ideas, scheduled or marked completed, with dates, locations, estimated costs and notes. Adds family challenges with start/end dates, progress counts and completion tracking. The module is family-shared and available to invited members; creator/adult role checks govern record editing and deletion.


## Phase 26 — Family Community, Volunteering & Giving Center

Adds family community projects and opportunities, including volunteer projects, community service, fundraisers, helping relatives and family giving goals. Projects can track status, dates, organizations, locations, donation targets and volunteer-hour goals. A contribution log records volunteer hours, donations, fundraising, help for relatives, community service and acts of kindness, optionally linked to a project and family member. A family impact summary totals recorded volunteer hours, donations and logged acts. All records are family-shared and protected by RLS; project/log creation is attributed to the signed-in member, and edits/deletions are restricted by creator/adult role policies. Donation totals represent entries explicitly categorized as donations, not all monetary activity.


## Phase 27 — Family Skills, Talents & Knowledge Sharing Center

Adds family member skills and talents with experience levels and teach/share availability; a shared family knowledge library for guides, how-to notes, documents, videos, links, recipes and tips; and a schedule for workshops, mentoring, skill-sharing and family learning sessions. Sessions can be linked to a family skill, teacher and learner. Data is shared only with active family members through RLS; records are attributed to the creator, with creator/adult role controls for edits and deletion.


## Phase 28 — Family History, Genealogy & Ancestry Center

Adds multigenerational ancestor profiles with dates, places, generation/branch labels, biographies and optional photo URLs; explicit relative-to-relative relationships; sourced historical records (certificates, census, newspaper, military, immigration, letters and photos); and written oral histories with storyteller attribution and optional audio links. Four new tables use family-membership RLS, authenticated-only grants and creator/adult-manager edit/delete permissions. Composite foreign keys ensure linked people and records belong to the same family. URLs are references only; this phase does not upload documents/audio or automatically retrieve genealogy records. Relationship entries are manually recorded and are not an automatically inferred family tree.


## Household planner improvements

The daily chore board uses date-specific completion rows in `family_chore_completions`; checking a task records who completed it and when, and unchecking removes that day's completion without deleting the chore. The weekly dinner planner stores the cook in `family_meal_plans.cook_user_id`, linked to an active family member. Tacoma weather uses Open-Meteo with Fahrenheit temperatures, mph wind, timeout handling and a manual retry. The heritage tree visualizes parent/child generations and spouse pairs from the existing `family_ancestors` and `family_ancestor_relationships` tables; relationships are explicitly entered and are not inferred from names.


## Phase 29 — Private Family Video Shoutouts

Adds a family-only short-video feed for greetings, birthday wishes, congratulations and everyday updates. Active family members can upload MP4, WebM or MOV videos up to 30 seconds and 25 MB, add a title and optional short message, and watch videos using time-limited signed URLs. Media is stored in the existing private `family-memories` bucket under family/member-scoped paths. Row Level Security limits feed visibility to active family members; creators can delete their own posts and family owners/admins can moderate posts. Browser camera capture depends on device support; file selection is available on supported devices. The page is linked from the family dashboard and main navigation.


## Phase 30 — Family Notification Reliability & Weekly Briefings

Adds idempotent scheduled in-app reminder delivery and a weekly family briefing covering upcoming events, assigned chores, safety checklist tasks and reminders. Respects each member's existing notification preferences and quiet hours. Emergency-contact reads are narrowed to Owner/Admin/Adult by the reviewed Phase 30 reference SQL. Email and browser push are not included. Deployment requires a reviewed database migration, a deployed Edge Function and configured scheduler secrets; production remains unchanged until those gates pass.
