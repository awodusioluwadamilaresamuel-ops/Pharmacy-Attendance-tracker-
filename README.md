# Pharmacy Class Attendance (Vercel)

GPS-verified class attendance for pharmacy students at FUOYE.
Static front end in `public/`, serverless API in `api/`, data in Upstash Redis.

## How it works
- **Students** open the site, enter name and matric number, verify location, submit. No accounts needed.
- **Server-side checks** (not bypassable from the browser): attendance must be open, the GPS reading must be
  fresh, accuracy 15 m or better, and within the governor's radius (default 10 m) of the venue. The venue
  coordinates are never sent to students.
- **One record per matric number per session**, and one student per device per session.
  Optional **class list**: when set, only listed matric numbers can sign.
- **Flags** for review: identical GPS coordinates shared by different students.
- **Encryption at rest**: names and matric numbers are encrypted with AES-256-GCM (key from `DATA_KEY`).
  Matric numbers are indexed only by HMAC.
- **Governor** signs in with `ADMIN_PASSWORD` (rate limited, 2-hour signed session) and can set course code,
  title, lecturer, radius, venue, open/close, new session, class list, view records and export CSV.

## Deploy
1. Push this folder to a GitHub repo (or use the Vercel CLI: `npm i -g vercel && vercel`).
2. In Vercel: **Add New > Project**, import the repo. No build settings needed.
3. Add a database: Project > **Storage / Marketplace > Upstash Redis** > create and connect.
   This adds `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_URL` / `KV_REST_API_TOKEN`).
4. Add environment variables (Project > Settings > Environment Variables):
   - `ADMIN_PASSWORD`: a long passphrase
   - `DATA_KEY`: 64 random hex characters, e.g. `openssl rand -hex 32`
   - `SESSION_SECRET`: another 64 random hex characters
   Keep a safe copy of `DATA_KEY`. If it is lost or changed, stored records can no longer be read.
5. Redeploy so the variables take effect. Open the site on a phone and test.

## First use
1. Open the site, tap **Class governor access** at the bottom, sign in.
2. Setup: save course code, title, lecturer and distance.
3. Stand at the venue, wait for GPS accuracy of 10 m or better, tap **Set venue here**.
4. (Optional) paste the class list.
5. Tap **Open attendance**. Students can now mark attendance from the venue.
6. Records tab: view names, export CSV. **New session** starts a fresh list for the next class.

## Known limits
- GPS can be faked on a rooted or modified phone. The server checks make casual cheating hard
  (wrong place, stale or weak GPS, shared devices, duplicate matrics, identical coordinates), but no
  browser-based check is unbreakable. Review flagged records.
- Indoors, phones often cannot reach 15 m accuracy. Students may need to step near a window or outside.
- Without a class list, anyone who knows a matric number and is at the venue can sign for it.
  Use the class list for stronger control.

## Local development
`npm i -g vercel`, copy `.env.example` to `.env.local`, fill it in, run `vercel dev`.
