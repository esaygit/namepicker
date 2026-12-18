# Little Secret

A shared gift name draw. Each person enters their name and gets one assigned recipient. Names match regardless of capitalization. Each recipient is used once, and nobody is assigned themselves.

## Set up Supabase

1. In Supabase, open **SQL Editor** and run [`supabase/schema.sql`](./supabase/schema.sql). You can run it again to update an existing setup.
2. Before anyone draws, add all participant names in SQL Editor. Names must be unique, even if capitalization is ignored:

   ```sql
   insert into public.gift_name_pool (name)
   values ('Avery'), ('Jordan'), ('Riley');
   ```

3. Give everyone the GitHub Pages link. Each person types their own name and taps **See my person**. If they return later and enter the same name, they’ll see the same recipient.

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

The link does not verify who is using it. Anyone with the link could enter another participant’s name, so only share it with the group.
