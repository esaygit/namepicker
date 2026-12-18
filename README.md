# Little Secret

A shared, browser-based gift name draw. Supabase holds the pool and guarantees each name is drawn only once, including when people click from different devices at the same time.

## Set up Supabase

1. In Supabase, open **SQL Editor** and run [`supabase/schema.sql`](./supabase/schema.sql).
2. When the participant list is ready, add names in SQL Editor:

   ```sql
   insert into public.gift_name_pool (name)
   values ('Avery'), ('Jordan'), ('Riley');
   ```

3. Give everyone the GitHub Pages link. Each click draws and removes one random name. Anyone with the link can draw, so share it only with the group.

To clear the pool and all draws before a new exchange:

```sql
truncate table public.gift_draw_requests, public.gift_name_pool restart identity;
```

## Local development

Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from your Supabase project settings. Then run:

```sh
npm ci
npm run dev
```

The `.env` file is git-ignored. The publishable key is included in the public site bundle; never use a Supabase `service_role` key in this app.

## GitHub Pages

The workflow in `.github/workflows/deploy.yml` builds the Vite site for the `namepicker` repository and deploys it to Pages. Add these repository Actions secrets with the exact names shown:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

The workflow expects the repository's default deployment branch to be `main`. If you already have another Pages deployment workflow, disable or update it so two workflows do not compete to deploy.

The public link is not participant authentication: anyone who gets it can draw a name. The database prevents duplicate draws and hides the remaining names, but it does not prevent someone from clicking more than once.
