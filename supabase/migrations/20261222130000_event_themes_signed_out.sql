-- Signed-out readers can load themes.
--
-- The read policy on event_themes asked is_platform_admin(), which anon may
-- not execute, so every signed-out read failed with "permission denied" and
-- public pages showed a theme's colour but not its background. Admins never
-- needed that branch: "Platform admins manage themes" is FOR ALL and already
-- lets them read drafts. Who can read what is otherwise unchanged.

alter policy "Read public or in-use themes"
  on public.event_themes
  using (status = 'public' or public.event_theme_in_use(key));
