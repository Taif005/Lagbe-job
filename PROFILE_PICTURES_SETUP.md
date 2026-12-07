# Profile pictures (applicants and recruiters)

Applicants (**My profile**) and recruiters (**Company profile**) can upload,
preview, change and remove a profile picture. The picture appears in the
dashboard header, on the profile page, and everywhere the app already shows
that person's avatar (recruiters' applicant lists and application details,
admin user lists).

## How it works

| Item | Setting |
|---|---|
| Storage bucket | `profile-pictures` (**public**) |
| File types | JPG/JPEG, PNG, WebP — checked in the browser **and** enforced by the bucket |
| Maximum size | 5 MB — checked in the browser **and** enforced by the bucket |
| File location | `<user id>/<random id>.<jpg/png/webp>` |
| Database column | existing `profiles.profile_photo_url` (no schema change) |
| Old files | deleted automatically when a picture is replaced or removed |

**Who can do what (enforced by Supabase Storage policies):**

- A signed-in user can upload, replace, list and delete files **only in their own folder** (the folder name must equal their user id).
- Nobody can overwrite or delete another user's picture.
- Profile rows: users can still update only their own profile (existing policies, unchanged). Only the picture column is changed by the upload.
- Admins keep their existing rights (they can still edit a profile's photo link from User details).

**Why a public bucket:** profile photos are already shown to recruiters,
admins and in headers using plain image links. A public bucket keeps that
working everywhere without extra code. It means **anyone who has a picture's
link can view that picture**, so users should only upload a picture they are
happy to show. Resumes stay in the separate **private** `resumes` bucket.

## Step 1 — run migration 010

Supabase Dashboard → **SQL Editor** → New query. Paste the whole file and click **Run**:

```powershell
notepad "E:\Job Hunt\job-hunt-frontend\supabase\migrations\20261211_010_profile_pictures.sql"
```

It creates the bucket with the size and type limits, plus the four own-folder
policies. You do not need to create the bucket by hand.

## Step 2 — verify

Run this file the same way. Every row should say **ok**:

```powershell
notepad "E:\Job Hunt\job-hunt-frontend\supabase\verify_profile_pictures.sql"
```

You can also look in Supabase → **Storage**: the bucket `profile-pictures`
should be listed as **Public**.

## Step 3 — test both roles

```powershell
cd "E:\Job Hunt\job-hunt-frontend"
```

```powershell
npm.cmd run dev
```

**Applicant:** sign in → **My profile**.

1. With no picture, initials are shown → click **Upload picture**, choose a JPG/PNG/WebP.
2. A preview appears ("not saved yet") → **Cancel** discards it; choose again and click **Save picture**.
3. The picture appears on the page and in the top-right header straight away.
4. **Change picture** → choose another → Save. The new picture replaces the old one (the old file is deleted in Storage → profile-pictures → your user id folder).
5. **Remove** → confirm → initials return and the file is gone from Storage.
6. Try a GIF, a PDF renamed to `.png`, or a file over 5 MB → a clear error, and nothing is uploaded.

**Recruiter:** sign in → **Company profile** → repeat steps 1–6. The header
avatar shows your personal picture (or your company logo if you have no picture).

**Cross-check:** apply to a job as the applicant, then open that application as
the recruiter. The applicant's picture is shown in the applicant list and details.
