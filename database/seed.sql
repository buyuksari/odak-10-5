-- Gösterim envanteri. Toplantı odaları için değiştirilebilir demo sınırı 6 kişidir.
insert into odak.areas(code,name,floor_number) values
  ('bahce','Bahçe',0),('zemin','Kafe alanı',0),('toplanti','Toplantı odaları',1),
  ('bir','Grup masaları',1),('iki','Sessiz çalışma alanı',2)
on conflict(code) do update set name=excluded.name;

insert into odak.places(area_id,code,capacity)
select a.id,s.code,s.capacity from (
  select 'bahce' as area,'B-01' as code,15 as capacity
  union all select 'zemin','Z-01',30
  union all select 'toplanti','T-'||lpad(n::text,2,'0'),6 from generate_series(1,4) n
  union all select 'bir','G-'||lpad(n::text,2,'0'),6 from generate_series(1,5) n
  union all select 'iki','S-'||lpad(n::text,2,'0'),1 from generate_series(1,40) n
) s join odak.areas a on a.code=s.area
on conflict(code) do update set capacity=excluded.capacity;
-- Eski örnek yer geçmiş kayıtlar için saklanır.
update odak.places set active=false where code='Z-02';
