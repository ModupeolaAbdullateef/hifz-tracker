# Hifdh Portal

A mobile-first web portal that replaces the Brothers and Sisters Excel record
sheets for the Hifdh class. Teachers record the whole class from a phone,
students see their own up-to-date record from a personal link, and every
Excel rule (carry-over, status, colours, juz tests, attendance) runs
automatically.

Built with Vite + React + TypeScript and Supabase (Postgres + RPC functions),
hosted on GitHub Pages via GitHub Actions. The specification is
“Hifdh Portal - User Stories for the Developer”.

## Roles

| Role | How they log in | What they see |
| --- | --- | --- |
| Admin | Admin code, then pick their name (only teachers given admin access are listed) or type it | Every class, every page, and ended classes on the Archive page |
| Teacher | Their class code (e.g. Brothers or Sisters), then pick their name | Only the open classes they teach; with more than one, they pick the class at the top |
| Student | Student login (ID or name + 4-digit PIN), or their personal link | Their Weekly Record (where they write their revision and tick their partner revision), My targets, My progress, Highlights and Reminders |

Staff stay logged in on a device for 12 hours.

## For teachers

- **Weekly Record**: today's week opens by default. Tap a name to open that
  student alone: type the New Hifdh pages done (green when it meets the target,
  amber when lower), tap **Y**, **N** or **Part** for previous pages, **Y** /
  **N** for Tajweed, and write a note for the week. The student writes their
  own revision; you read it. **Absent** next to the name marks the whole week
  Absent in one tap. Your initials go on each
  result automatically; change them in the Initials box if someone else tested.
  Results save straight away and, with no signal, are queued and sent when
  you're back online (the “waiting to sync” badge shows how many). Change the
  student's **Current juz** under their name; **10-week record** opens the
  student record page (there is no “More details”).
- **Overview** (desktop): one row per student with weeks 1–10, Total memorised, Expected
  by now, Total projected, Status, Weeks absent and Attendance. Tap a name to
  open their Weekly Record for this week. **Print** gives a one-page copy with name lines only.
- **This week issues** (admin only): Behind, Absent, Revision not done, Juz tests due, Test results.
- **Student record page**: the only place the 10-week grid appears. Current
  juz, target and progress at the top; one row each for New Hifdh, Juz test,
  5 previous pages and Revision (suggested, and done by student); an absent
  week is one grey band; five colours. Teachers can change the current juz
  and schedule a juz test here; only the admin edits the grid (tap a cell, or
  “All rows (set-up)” for plans and the “Revise this week” suggestion).
- **Reminders**: each student's targets for the week, ready to send on WhatsApp.

## For the admin

- **Import**: upload “Record sheets - Brothers.xlsx” / “Sisters.xlsx”. The
  preview shows counts, unreadable rows, and any student whose portal totals
  differ from Excel's own (columns P–V) before anything is saved.
- **Terms**: create a 10-week term by ticking who is continuing (they take
  their lines, current juz and total so far with them), rename a term, move or
  cancel a week, add a replacement date for a cancelled week, move old terms to
  history. Breaks added here show on the home page with the term dates.
- **Attendance**: weekly attendance for the ticked students, to print or PDF.
- **Term report**: figures worked out from the term, with wording carried over
  from the last report; print, PDF or Word.
- **Other courses**: the other courses shown on the home page.
- **Students**: add (with line templates), rename (the link stays the same),
  mark as left (removed from pairs, record kept), archive, new PIN, export or
  permanently delete a student's data (UK GDPR). Tick several students to mark
  them left, remove them from the term or delete them together. **Undo** is
  offered just after adding a student.
- **Registration**: who's registered this term and who has paid.
- **Partners**: pairs or threes; duplicates are shown in red; printable cards.
- **Teachers**: tick the class or classes each teacher teaches. New teachers
  get teacher access only; admin access is a separate tick box. The list shows
  the teachers of the class selected at the top.
- **Archive**: end a class (with its end date) so only the admin can open it,
  read-only, with print and export; reopen it, or add a new class.
- **Terms**: edit any term from the list; see who is in it, add a new student,
  or "Add from previous terms" (active, left, archived or from an ended class)
  with their original ID, history, lines, current juz, total pages memorised
  and revision plan. "End this term" deletes nothing and can be undone.
- **Codes** (type the admin code again to see and change every login code), **Audit** (every change, with undo), **Export**
  (Excel, or PDF via Print), plus Tips, Docs and Enquiries.

## The rules

All of section 7 lives in `src/hifdh/rules.ts`, with automated tests in
`src/hifdh/rules.test.ts` (`npm test`). The deploy runs the tests first and
stops if any fail.

## Design

The portal follows a side-menu layout: a dark side menu grouped Teaching,
Students, Set-up and Data (teachers see Teaching only), a sticky top bar with
the group and term, and a bottom button bar on phones. Colours are the
organisation's own (navy and teal), set in one block at the top of
`src/styles/theme.css`. Building blocks (page heads, panels, stat tiles,
dialogs, icons) live in `src/ui`.

## Setup

1. In the Supabase SQL editor, run `supabase/setup.sql`, then
   `supabase/hifdh.sql`, then `supabase/hifdh-class-days.sql` (class days per
   group for the home page) and `supabase/hifdh-weekly-record.sql` (the
   27/11/2026 review: Tajweed lines, juz tests on the Juz tests line, students
   writing their own revision, week notes, overall targets, Student login and
   the Quran map; it includes `hifdh-student-view.sql`), then
   `supabase/hifdh-classes.sql` (the 30/11/2026 stories: teachers allocated to
   one or more classes, admin access as a separate setting, End class and the
   Archive, returning students), then `supabase/hifdh-codes.sql` (the admin
   can see the login codes after typing the admin code again). All are safe
   to run again.
2. If this is a brand-new database, set the first codes once (see the bottom
   of `setup.sql`). Both groups start with the existing teacher code; give each
   group its own on the **Codes** page.
3. Copy `.env.example` to `.env` with the Supabase URL and anon key.
4. `npm install`, then `npm run dev`. `npm test` runs the rule tests.

Deploys happen automatically on every push to `main` (the `VITE_SUPABASE_URL`
and `VITE_SUPABASE_ANON_KEY` repository secrets must be set).

## Security

- Row Level Security is on for every table with no policies, so the public key
  can't read tables directly. Everything goes through `SECURITY DEFINER`
  functions that check a staff session (and its group) or a student's link and
  PIN.
- Internal helper functions are explicitly locked so they can't be called with
  the public key.
- Failed codes and PINs are rate-limited.
