# BAYZZSTREAM

Modern Gen-Z streaming/catalog UI for a fan-made JKT48 community hub.

## Connected Supabase project
- Project: `jkt48-hub`
- Project ref: `ysjfczxnyvqhoebxuryc`
- Region: Southeast Asia (Singapore)
- The show-token tables and redeem RPC migration have already been applied to this Supabase project.

## Features
- Download-catalog inspired discovery UI (not a marketplace layout).
- Live player uses the separate playback endpoint.
- Theater schedule data reads from Supabase `public.schedules`; JKT48Connect is used only for schedule sync/information.
- Replay catalog reads from a safe Supabase RPC; JKT48Connect is used only for theater schedule/poster information.
- Supabase email/password login.
- One-time redeem token per show, stored hashed in Supabase.
- Playback endpoint is protected by a server-side check against `show_access_grants`.
- Copyright footer: BAYZZSTREAM.

## Setup
1. Salin `.env.example` ke `.env.local` (di Vercel: Project Settings → Environment Variables).
2. URL + publishable key Supabase sudah benar untuk project `jkt48-hub`.
3. Isi `JKT48CONNECT_API_KEY` dengan key baru `jkc_...` dari https://api.jkt48connect.app/dashboard/keys. Host lama `v2.jkt48connect.com` otomatis dialihkan ke `api.jkt48connect.app`; key dikirim lewat header `X-API-Key` dari server.
4. Key yang sama harus dipasang di Supabase supaya cron `sync-schedule` mengisi tabel `schedules` (SQL Editor):
   `update public.private_config set value='jkc_KEY_BARU' where key in ('api_key','api_key_main');`
5. `npm install` lalu `npm run dev`. Cek koneksi di `/api/status`.

## Redeem token administration
Tokens are stored as SHA-256 hashes in `public.show_access_tokens`. Only admins can manage the table through RLS.
To create a token for a schedule, use Supabase SQL Editor (replace schedule UUID and example code):

```sql
insert into public.show_access_tokens (code_hash, schedule_id, note)
values (
  encode(extensions.digest(upper('BAYZZ-ABCD-1234'), 'sha256'), 'hex'),
  'PUT-SCHEDULE-UUID-HERE',
  'Token giveaway show'
);
```

A token can be redeemed once for the schedule it belongs to. The function `public.redeem_show_token(p_code, p_schedule_id)` validates it atomically and records access in `public.show_access_grants`.

## Playback integration (terverifikasi)
`GET https://st.jkt48connect.com/api/v2/stream/playback` hanya menerima request dengan header `Origin` dan `Referer` = `PLAYBACK_HOST` (`https://xvistream.biz.id`). Tanpa itu jawabannya 403 "Direct playback stream access is not allowed". Jika host diterima tapi belum ada show live, jawabannya 404 `{ok:false,error:"Belum ada show GOLD ... yang sedang live"}`.
Server (`/api/playback`) memeriksa `show_access_grants` dulu, lalu memanggil endpoint itu dan hanya meneruskan URL stream ke browser. Karena player di browser juga mengirim Origin halaman, deploy produksi di domain `xvistream.biz.id`.

## Notes
- Schedules must be synced/inserted into `public.schedules` before the show list and redeem form can target them.
- Email confirmation can be disabled in Supabase Authentication settings if you want signup/login without email verification.
- Never put a Supabase service-role key or playback credentials in frontend environment variables.
- The fan project is not affiliated with JKT48.
