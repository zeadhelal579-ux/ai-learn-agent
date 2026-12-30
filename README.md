# AI Track — Full interactive deployment

The original Arabic React application for AI Track, with complete student and leader interfaces, 21 curriculum units, 3 levels, 3 projects, a populated cohort of 16 students, placement assessment and quizzes.

- **zead / ستيودنت** — student with existing curriculum progress.
- **هوست** — leader dashboard with sample students, projects, help requests and invitations.
- **طالب متقدم** — access all 21 units and the final project.
- **طالب جديد** — the full placement test and personalized plan.
- Local lesson retrieval and simulated mentor responses, with references. All state stays in browser session storage. No Supabase or Cloudflare credentials are needed.

## Vercel

Use the `frontend-deploy` branch, repository root, Vite framework, `npm run build`, output `frontend/dist`. The included vercel.json configures deployment and client-side routing.

```bash
npm ci
npm run build
npm run preview -- --port 9324
```

Curriculum attribution: AI Engineering from Scratch by Rohit Ghumare, MIT license included in the public directory.
