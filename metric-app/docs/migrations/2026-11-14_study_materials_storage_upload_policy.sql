create policy "Scoped staff can upload study materials"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'study-materials'
  and (storage.foldername(name))[1] = 'uploads'
  and exists (
    select 1
    from public.profiles profile
    where profile.id = auth.uid()
      and (
        (
          profile.role = 'admin'
          and exists (
            select 1
            from public.admins admin
            join public.programs program on program.school_id = admin.school_id
            where admin.user_id = profile.id
              and program.id::text = (storage.foldername(name))[2]
          )
        )
        or (
          profile.role = 'faculty'
          and exists (
            select 1
            from public.faculty faculty
            where faculty.user_id = profile.id
              and faculty.program_id::text = (storage.foldername(name))[2]
          )
        )
      )
  )
);
