-- Limit every table and function to the server-only service-role client.
-- Apply AFTER the four earlier migrations. Safe to run more than once.
--
-- Postgres lets everyone execute a new function by default, and Supabase exposes
-- functions in `public` over its API. apply_progress_event and bump_ai_usage are
-- SECURITY DEFINER, so they bypass RLS: without this, anyone holding the public
-- anon key could change any profile's XP or AI usage.
revoke execute on function public.apply_progress_event(uuid, text, int, jsonb, boolean)
  from public, anon, authenticated;
revoke execute on function public.bump_ai_usage(uuid, int, int, int)
  from public, anon, authenticated;

grant execute on function public.apply_progress_event(uuid, text, int, jsonb, boolean)
  to service_role;
grant execute on function public.bump_ai_usage(uuid, int, int, int)
  to service_role;

-- Explicit, so this does not depend on a project's default privileges.
grant usage on schema public to service_role;
grant select, insert, update, delete on
  public.profiles, public.analyses, public.saved_snippets,
  public.user_progress, public.xp_events, public.code_executions,
  public.chat_conversations, public.chat_messages, public.ai_usage
  to service_role;
