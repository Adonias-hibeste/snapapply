-- M5 step 12: notification kinds for deal events (D75). In their own migration because a new
-- enum value can only be used once the change that adds it is committed.
alter type public.notification_kind add value if not exists 'deal_viewed';
alter type public.notification_kind add value if not exists 'deal_commented';
alter type public.notification_kind add value if not exists 'deal_addons';
alter type public.notification_kind add value if not exists 'deal_accepted';
alter type public.notification_kind add value if not exists 'deal_signed';
alter type public.notification_kind add value if not exists 'deal_expired';
