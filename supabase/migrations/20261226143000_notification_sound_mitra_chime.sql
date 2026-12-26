-- Widen notification_preferences.sound constraint to support the new studio chime
-- ('mitra_chime'), OS system default ('default'), and 'silent', while keeping legacy
-- 'signature' / 'soft' values readable during rollout.

ALTER TABLE public.notification_preferences
  DROP CONSTRAINT IF EXISTS notification_preferences_sound_check;

ALTER TABLE public.notification_preferences
  ADD CONSTRAINT notification_preferences_sound_check
  CHECK (sound IN ('mitra_chime', 'default', 'silent', 'signature', 'soft'));

ALTER TABLE public.notification_preferences
  ALTER COLUMN sound SET DEFAULT 'mitra_chime';

UPDATE public.notification_preferences
  SET sound = 'mitra_chime'
  WHERE sound IN ('signature', 'soft');
