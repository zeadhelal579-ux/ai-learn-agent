# AI Track — AI and adaptive curriculum

- `backend/src/ai.ts` retrieves lesson excerpts, assembles lesson-aware prompts, calls Workers AI and returns source references.
- `backend/src/curriculum.ts` implements placement assessment, grading, adaptive schedules and access checks.
- `backend/content/track.mjs` defines 21 units across three levels.
- `backend/scripts/build-content.mjs` prepares the licensed curriculum.

```bash
npm ci
npm run content
```

This branch contains the original AI module and its curriculum sources. See the [backend branch](../../tree/backend) for the live Worker, database integration, deployment and testing.
