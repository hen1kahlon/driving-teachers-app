-- Local development seed. Invented data only: these schools do not exist.
insert into public.schools (name, city, status, source) values
  ('בית ספר לנהיגה דוגמה', 'תל אביב', 'verified', 'seed'),
  ('נהיגה בטוחה לדוגמה', 'חיפה', 'verified', 'seed'),
  ('אקספרס לדוגמה', 'ירושלים', 'verified', 'seed'),
  ('הגלגל המומצא', 'באר שבע', 'verified', 'seed'),
  ('דרך המלך לדוגמה', 'ראשון לציון', 'verified', 'seed');

-- While the launch gates are closed, only these test emails can sign up.
update public.app_settings
   set value = '["teacher1@example.com", "teacher2@example.com", "admin@example.com"]'::jsonb
 where key = 'test_signup_allowlist';
