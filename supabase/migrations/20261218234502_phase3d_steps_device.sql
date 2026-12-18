-- Which device the day's step count came from (e.g. "Oura", "Apple Watch"); null = Apple Health's merged total.
alter table public.daily_steps add column if not exists device text check (device is null or char_length(device) <= 60);
