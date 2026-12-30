# AI Track | AI Engineering Learning Platform

An Arabic learning platform for AI engineering cohorts. It combines adaptive study plans, full curriculum lessons, assessments, project submissions, a lesson-aware assistant and leader dashboards.

## Features

- Student registration, account management and cohort enrollment.
- Placement assessment and personalized weekly learning roadmaps.
- 21 units across three levels: foundations, LLM applications and agent engineering.
- Lesson content, quizzes, project submissions, progress tracking and feedback.
- Leader dashboard for student progress, project reviews, help requests and cohort invites.
- Retrieval-grounded study mentor with lesson citations, usage limits and timeout handling.

## Architecture

| Layer | Technology |
| --- | --- |
| Frontend | React, Vite, TypeScript, Markdown, KaTeX |
| Backend | Cloudflare Workers, TypeScript |
| Authentication & database | Supabase Auth, PostgreSQL |
| AI | Workers AI, lesson retrieval and curriculum context |
| Showcase | Vite static deployment, browser session data |

## Repository branches

| Branch | Description |
| --- | --- |
| [main](../../tree/main) | Project overview |
| [frontend](../../tree/frontend) | Original student and leader React source |
| [backend](../../tree/backend) | Complete Worker, migrations, tests, shared contracts, documents and course sources |
| [ai](../../tree/ai) | AI mentor, curriculum, placement, grading and retrieval source |
| [frontend-deploy](../../tree/frontend-deploy) | Full original UI with interactive sample data for Vercel |

## Try the complete showcase

The deployment branch includes original course content, a cohort of 16 fictional students, project reviews, help requests, invites and four sample roles.

- **zead / ستيودنت** — student with existing progress.
- **هوست** — leader dashboard.
- **طالب جديد** — placement assessment and study plan.
- **طالب متقدم** — full curriculum access and final project.

The assistant in the showcase retrieves relevant curriculum excerpts locally. Production AI calls use the Workers AI integration in the AI/backend branches.

Vercel settings: production branch `frontend-deploy`, root `.`, Vite framework, build command `npm run build`, output `frontend/dist`. No environment variables are needed.

## Development

Combine the backend and frontend branch directories in the original monorepo layout, install dependencies and follow the backend README. Original licensed curriculum files required by the build are included. The full upstream vendor source snapshot is preserved in a compressed archive on the backend branch.

The course material is based on AI Engineering from Scratch by Rohit Ghumare, distributed under the MIT license.

## العربية

تراك AI منصة تعليمية عربية لهندسة الذكاء الاصطناعي. تشمل اختبار تحديد المستوى، خطة مذاكرة، الدروس والاختبارات والمشاريع، ومساعد مذاكرة مرتبط بالمنهج، ولوحة متابعة للّيدر. نسخة العرض تشمل بيانات افتراضية كاملة للطالب والدفعة.
