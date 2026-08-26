// database/migrations/20260718000100_upgrade_calendar_enterprise.js

import { Schema } from '#rawmongo';

const NEW_COLLECTIONS = [
  'calendars',
  'calendar_members',
  'calendar_event_attendees',
  'calendar_event_reminders',
  'calendar_activity_logs',
  'calendar_notifications',
];

async function ensure(name) {
  if (typeof Schema.ensureCollection === 'function') return Schema.ensureCollection(name);
  try {
    return await Schema.create(name, () => {});
  } catch (error) {
    if (/already exists|NamespaceExists/i.test(String(error?.message || error))) return false;
    throw error;
  }
}

export default class UpgradeCalendarEnterprise {
  async up() {
    await ensure('calendar_events');
    for (const name of NEW_COLLECTIONS) await ensure(name);

    await Schema.table('calendars', (collection) => {
      collection.index(
        { owner_id: 1, system_key: 1 },
        { unique: true, name: 'calendars_owner_system_unique', partialFilterExpression: { system_key: { $in: ['private', 'public'] } } },
      );
      collection.index({ slug: 1 }, { unique: true, name: 'calendars_slug_unique' });
      collection.index({ owner_id: 1, active: 1, archived_at: 1 }, { name: 'calendars_owner_active' });
      collection.index({ visibility: 1, active: 1, name: 1 }, { name: 'calendars_visibility_active' });
      collection.index({ kind: 1, owner_id: 1 }, { name: 'calendars_kind_owner' });
    }, { failFast: true });

    await Schema.table('calendar_members', (collection) => {
      collection.index(
        { calendar_id: 1, user_id: 1 },
        { unique: true, name: 'calendar_members_calendar_user_unique' },
      );
      collection.index({ user_id: 1, status: 1, active: 1 }, { name: 'calendar_members_user_status' });
      collection.index({ calendar_id: 1, role: 1, active: 1 }, { name: 'calendar_members_calendar_role' });
      collection.index({ invited_at: -1 }, { name: 'calendar_members_invited_timeline' });
    }, { failFast: true });

    await Schema.table('calendar_events', (collection) => {
      collection.index({ calendar_id: 1, start: 1, end: 1, status: 1 }, { name: 'calendar_events_range' });
      collection.index({ organizer_id: 1, start: 1, status: 1 }, { name: 'calendar_events_organizer_range' });
      collection.index({ attendee_ids: 1, start: 1, status: 1 }, { name: 'calendar_events_attendee_range' });
      collection.index({ visibility: 1, start: 1, status: 1 }, { name: 'calendar_events_public_range' });
      collection.index({ type: 1, calendar_id: 1, start: 1 }, { name: 'calendar_events_type_calendar' });
      collection.index({ 'recurrence.frequency': 1, 'recurrence.until': 1, start: 1 }, { name: 'calendar_events_recurrence' });
      collection.index({ calendar_id: 1, version: 1 }, { name: 'calendar_events_version' });
      collection.index({ deletedAt: 1 }, { sparse: true, name: 'calendar_events_deleted' });
    }, { failFast: true });

    await Schema.table('calendar_event_attendees', (collection) => {
      collection.index(
        { event_id: 1, user_id: 1 },
        { unique: true, name: 'calendar_attendees_event_user_unique' },
      );
      collection.index({ user_id: 1, status: 1, active: 1 }, { name: 'calendar_attendees_user_status' });
      collection.index({ calendar_id: 1, user_id: 1, active: 1 }, { name: 'calendar_attendees_calendar_user' });
      collection.index({ event_id: 1, role: 1, status: 1 }, { name: 'calendar_attendees_event_role' });
    }, { failFast: true });

    await Schema.table('calendar_event_reminders', (collection) => {
      collection.index(
        { event_id: 1, user_id: 1, minutes_before: 1, channel: 1 },
        { unique: true, name: 'calendar_reminders_event_user_unique' },
      );
      collection.index({ status: 1, remind_at: 1, available_at: 1 }, { name: 'calendar_reminders_due' });
      collection.index({ user_id: 1, status: 1, remind_at: 1 }, { name: 'calendar_reminders_user_due' });
      collection.index({ event_id: 1, status: 1 }, { name: 'calendar_reminders_event_status' });
      collection.index({ lease_until: 1, status: 1 }, { sparse: true, name: 'calendar_reminders_lease' });
    }, { failFast: true });

    await Schema.table('calendar_activity_logs', (collection) => {
      collection.index({ event_id: 1, createdAt: -1 }, { name: 'calendar_activity_event_timeline' });
      collection.index({ calendar_id: 1, createdAt: -1 }, { name: 'calendar_activity_calendar_timeline' });
      collection.index({ actor_id: 1, createdAt: -1 }, { name: 'calendar_activity_actor_timeline' });
      collection.index({ action: 1, createdAt: -1 }, { name: 'calendar_activity_action_timeline' });
      collection.index({ request_id: 1 }, { sparse: true, name: 'calendar_activity_request' });
    }, { failFast: true });

    await Schema.table('calendar_notifications', (collection) => {
      collection.index({ user_id: 1, read_at: 1, createdAt: -1 }, { name: 'calendar_notifications_user_unread' });
      collection.index({ event_id: 1, user_id: 1, createdAt: -1 }, { name: 'calendar_notifications_event_user' });
      collection.index({ calendar_id: 1, user_id: 1, createdAt: -1 }, { name: 'calendar_notifications_calendar_user' });
      collection.index({ expires_at: 1 }, { expireAfterSeconds: 0, sparse: true, name: 'calendar_notifications_expiry' });
    }, { failFast: true });
  }

  async down() {
    // Preserve calendar_events because it existed before this enterprise upgrade.
    for (const name of [...NEW_COLLECTIONS].reverse()) {
      if (typeof Schema.dropIfExists === 'function') await Schema.dropIfExists(name);
      else await Schema.drop(name).catch(() => {});
    }
  }
}
