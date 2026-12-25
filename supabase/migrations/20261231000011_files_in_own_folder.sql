-- A file path that a teacher can write must be inside the teacher's own folder.
-- The server opens and deletes files with the secret key, by the path in the row, so the row itself has to be trusted.
-- (accountant_packages is written by the server only.)
alter table public.videos
  add constraint videos_files_in_own_folder check (
    starts_with(file_path, teacher_id::text || '/') and position('..' in file_path) = 0
    and (edited_path is null or (starts_with(edited_path, teacher_id::text || '/') and position('..' in edited_path) = 0))
  );

alter table public.expense_uploads
  add constraint expense_uploads_file_in_own_folder check (starts_with(file_path, teacher_id::text || '/') and position('..' in file_path) = 0);

alter table public.expense_pages
  add constraint expense_pages_image_in_own_folder check (starts_with(image_path, teacher_id::text || '/') and position('..' in image_path) = 0);

alter table public.income_reports
  add constraint income_reports_file_in_own_folder check (
    file_path is null or (starts_with(file_path, teacher_id::text || '/') and position('..' in file_path) = 0)
  );
