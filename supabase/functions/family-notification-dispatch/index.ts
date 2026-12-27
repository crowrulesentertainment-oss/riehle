import { createClient } from "https://esm.sh/@supabase/supabase-js@2.95.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const addDays = (dateText, days) => {
  const date = new Date(dateText + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

function safeTimeZone(value) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(new Date());
    return value;
  } catch {
    return "UTC";
  }
}

function localParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, weekday: "short", year: "numeric", month: "2-digit",
    day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

function inQuietHours(preference, parts) {
  const start = preference?.quiet_hours_start;
  const end = preference?.quiet_hours_end;
  if (!start || !end) return false;
  const now = Number(parts.hour) * 60 + Number(parts.minute);
  const toMinutes = (value) => {
    const [hour, minute] = value.split(":").map(Number);
    return hour * 60 + minute;
  };
  const from = toMinutes(start);
  const until = toMinutes(end);
  if (from === until) return false;
  return from < until ? now >= from && now < until : now >= from || now < until;
}

async function queueNotification(admin, row) {
  const { error } = await admin.from("family_notifications").upsert(row, {
    onConflict: "family_id,user_id,dedupe_key",
    ignoreDuplicates: true,
  });
  if (error) throw error;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const cronSecret = Deno.env.get("FAMILY_NOTIFICATION_CRON_SECRET");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  if (!cronSecret || !serviceKey || !supabaseUrl) {
    return json({ error: "Notification dispatcher is not configured." }, 503);
  }
  if (request.headers.get("x-cron-secret") !== cronSecret) {
    return json({ error: "Unauthorized" }, 401);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const now = new Date();
  const nowIso = now.toISOString();
  const horizonIso = new Date(now.getTime() + 7 * 86400000).toISOString();
  const overdueCutoff = new Date(now.getTime() - 7 * 86400000).toISOString();

  const { data: families, error: familyError } = await admin
    .from("families").select("id,name,timezone");
  if (familyError) return json({ error: "Unable to load family schedules." }, 500);

  let queuedReminderAttempts = 0;
  let queuedDigestAttempts = 0;
  const failures = [];

  for (const family of families || []) {
    try {
      const timeZone = safeTimeZone(family.timezone || "UTC");
      const clock = localParts(now, timeZone);
      const localDate = `${clock.year}-${clock.month}-${clock.day}`;

      const [{ data: members, error: memberError }, { data: preferences, error: prefError }] =
        await Promise.all([
          admin.from("family_members")
            .select("user_id,display_name")
            .eq("family_id", family.id).eq("status", "active"),
          admin.from("family_member_notification_preferences")
            .select("user_id,reminders_enabled,calendar_alerts,chore_due_alerts,care_task_alerts,lead_minutes,quiet_hours_start,quiet_hours_end")
            .eq("family_id", family.id),
        ]);
      if (memberError || prefError) throw memberError || prefError;
      const activeMembers = members || [];
      const preferenceByUser = new Map((preferences || []).map((row) => [row.user_id, row]));
      const memberIds = activeMembers.map((member) => member.user_id);
      if (!memberIds.length) continue;

      const { data: dueReminders, error: reminderError } = await admin
        .from("family_smart_reminders")
        .select("id,title,details,recipient_user_id,remind_at,completed_at")
        .eq("family_id", family.id)
        .is("completed_at", null)
        .gte("remind_at", overdueCutoff)
        .lte("remind_at", nowIso);
      if (reminderError) throw reminderError;

      for (const reminder of dueReminders || []) {
        const recipients = reminder.recipient_user_id
          ? activeMembers.filter((member) => member.user_id === reminder.recipient_user_id)
          : activeMembers;
        for (const member of recipients) {
          const preference = preferenceByUser.get(member.user_id);
          const memberClock = localParts(now, timeZone);
          if (preference?.reminders_enabled === false || inQuietHours(preference, memberClock)) continue;
          await queueNotification(admin, {
            family_id: family.id,
            user_id: member.user_id,
            title: "Reminder: " + reminder.title,
            body: reminder.details || "A family reminder is due.",
            notification_type: "reminder",
            dedupe_key: "reminder:" + reminder.id,
          });
          queuedReminderAttempts++;
        }
      }

      // Weekly digest is generated once each Monday at 9:00 AM in the family's timezone.
      if (clock.weekday === "Mon" && Number(clock.hour) >= 9) {
        const digestEnd = addDays(localDate, 7);
        const [{ data: events, error: eventsError }, { data: chores, error: choresError },
          { data: safetyTasks, error: safetyError }, { data: upcomingReminders, error: upcomingError }] =
          await Promise.all([
            admin.from("family_events").select("title,starts_at")
              .eq("family_id", family.id).gte("starts_at", nowIso).lt("starts_at", horizonIso),
            admin.from("family_chores").select("title,due_date,assigned_to")
              .eq("family_id", family.id).eq("is_active", true)
              .gte("due_date", localDate).lte("due_date", digestEnd),
            admin.from("family_safety_checklist").select("task_title,due_date,assigned_to")
              .eq("family_id", family.id).eq("is_complete", false)
              .gte("due_date", localDate).lte("due_date", digestEnd),
            admin.from("family_smart_reminders").select("id,title,remind_at,recipient_user_id")
              .eq("family_id", family.id).is("completed_at", null)
              .gte("remind_at", nowIso).lt("remind_at", horizonIso),
          ]);
        if (eventsError || choresError || safetyError || upcomingError) {
          throw eventsError || choresError || safetyError || upcomingError;
        }

        for (const member of activeMembers) {
          const preference = preferenceByUser.get(member.user_id);
          if (preference?.reminders_enabled === false || inQuietHours(preference, clock)) continue;
          const items = [];
          if (preference?.calendar_alerts !== false) {
            for (const event of events || []) items.push("Event: " + event.title);
          }
          if (preference?.chore_due_alerts !== false) {
            for (const chore of chores || []) {
              if (!chore.assigned_to || chore.assigned_to === member.user_id) {
                items.push("Chore: " + chore.title + " (due " + chore.due_date + ")");
              }
            }
          }
          if (preference?.care_task_alerts !== false) {
            for (const task of safetyTasks || []) {
              if (!task.assigned_to || task.assigned_to === member.user_id) {
                items.push("Safety task: " + task.task_title + " (due " + task.due_date + ")");
              }
            }
          }
          if (preference?.reminders_enabled !== false) {
            for (const reminder of upcomingReminders || []) {
              if (!reminder.recipient_user_id || reminder.recipient_user_id === member.user_id) {
                items.push("Reminder: " + reminder.title);
              }
            }
          }
          if (!items.length) continue;
          await queueNotification(admin, {
            family_id: family.id,
            user_id: member.user_id,
            title: "Your family week ahead",
            body: items.slice(0, 12).join(" • ").slice(0, 1800),
            notification_type: "weekly_digest",
            dedupe_key: "weekly-digest:" + localDate,
          });
          queuedDigestAttempts++;
        }
      }
    } catch (error) {
      failures.push({ family_id: family.id, message: String(error?.message || "Dispatch failed").slice(0, 240) });
    }
  }

  if (failures.length) return json({
    ok: false, queuedReminderAttempts, queuedDigestAttempts, failures,
  }, 500);
  return json({ ok: true, queuedReminderAttempts, queuedDigestAttempts });
});
