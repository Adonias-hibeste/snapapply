-- profile_facts was granted the four table rights it needs but never had Supabase's default
-- grants taken away first, so signed-in users also held TRUNCATE (which ignores row-level
-- security and would empty the table for every workspace), REFERENCES and TRIGGER. The API cannot
-- send TRUNCATE, but the right should not exist. The rls test now checks every table for it.
revoke truncate, references, trigger on public.profile_facts from authenticated, anon;
