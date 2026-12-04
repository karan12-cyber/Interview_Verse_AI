# InterviewVerse AI API

Express 5 and Mongoose API for public landing-page submissions and the authenticated student dashboard.

## Setup

Requirements: Node.js 18 or later, npm, and a reachable MongoDB database.

1. Copy `.env.example` to `.env` and set `MONGODB_URI`, `JWT_SECRET`, and `JWT_REFRESH_SECRET`.
   Generate each secret with `node -p "require('node:crypto').randomBytes(48).toString('base64url')"`.
   Use stable values for the lifetime of the deployment and keep them private.
2. Install dependencies from the repository root:

```bash
npm install --prefix backend
```

3. Start the API:

```bash
npm run dev --prefix backend
```

The server defaults to port `5000`. Use `npm start --prefix backend` outside development. The frontend can use `VITE_API_URL=http://localhost:5000/api`; otherwise it calls `/api`, which the Vite development server proxies to port `5000`.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `NODE_ENV` | Runtime environment |
| `PORT` | Express listen port; defaults to `5000` |
| `MONGODB_URI` | MongoDB connection string |
| `JWT_SECRET` | The same signing secret used by the authentication service |
| `JWT_REFRESH_SECRET` | Secret used to sign refresh tokens; keep stable across backend instances |
| `CORS_ORIGIN` | Allowed frontend origin(s), comma separated |
| `RESUME_ANALYZER_URL` | Private FastAPI base URL; defaults to `http://127.0.0.1:8000` |
| `RESUME_ANALYZER_SERVICE_TOKEN` | Shared private service token; must match the Python service setting |
| `RESUME_ANALYZER_TIMEOUT_MS` | FastAPI request timeout; defaults to `180000` (1,000–300,000 ms accepted) |
| `RESUME_MAX_UPLOAD_BYTES` | Maximum PDF/DOCX upload size; defaults to `5242880` bytes |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name for profile photo uploads (optional) |
| `CLOUDINARY_API_KEY` | Cloudinary API key (optional) |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret (optional) |
| `VITE_API_URL` | Frontend API base URL, including `/api` |

Do not commit `.env`. The example file leaves secret values blank so you must generate deployment-specific values before startup.

The backend loads `backend/.env` by an absolute path, regardless of the directory from which Node is started. For a hosted server, add both secrets to that host's environment settings and restart/redeploy the API; a local `.env` file is not included in GitHub. If `JWT_SECRET` is absent, authenticated routes intentionally return `503 AUTH_NOT_CONFIGURED` rather than accepting unsigned or default-secret tokens.

## Authentication contract

The Node API entry point (`backend/index.js`) serves registration, OTP verification, login, refresh, Google OAuth, and resume-analysis routes. Auth routes use `backend/models/User.js`; the resume service uses `backend/src/models/User.js` against the same `users` collection. Login and OTP verification return access tokens signed with `JWT_SECRET`. Resume routes require `Authorization: Bearer <token>`, load an active student from MongoDB, and scope each analysis to that student.

`GET /api/auth/me` returns the signed-in user's safe profile; `PUT /api/auth/me/profile` updates editable fields only. Profile photo upload (`POST /api/auth/me/avatar`) and removal (`DELETE /api/auth/me/avatar`) require all three optional Cloudinary settings above. Photos are limited to JPG, PNG, or WEBP and 5 MB. Profile endpoints derive account identity from the verified JWT; clients cannot choose a user ID. Email, account role/status, and password are not editable through profile settings. Password hashes and OTP fields are excluded from normal reads.

## API routes

Successful responses have the shape `{ "success": true, "message": "...", "data": ... }`. Errors have `{ "success": false, "error": { "code": "...", "message": "..." } }`, with `details` for field validation errors.

| Method | Endpoint | Access | Behavior |
| --- | --- | --- | --- |
| `POST` | `/api/contact` | Public | Validate and store name, email, subject, and message. Rate limited. |
| `POST` | `/api/newsletter/subscribe` | Public | Normalize and store an email; duplicate subscriptions return `409`. Rate limited. |
| `GET` | `/api/public/stats` | Public | Count students, completed interviews, and published coding problems. |
| `GET` | `/api/auth/me` | Auth JWT | Read the signed-in user's safe profile. |
| `PUT` | `/api/auth/me/profile` | Auth JWT | Update name, target role, education, experience level, location, and bio. |
| `POST` | `/api/auth/me/avatar` | Auth JWT | Upload a JPG, PNG, or WEBP profile photo (maximum 5 MB) to Cloudinary. |
| `DELETE` | `/api/auth/me/avatar` | Auth JWT | Remove the signed-in user's profile photo. |
| `GET` | `/api/dashboard/overview` | Student JWT | Return profile summary, real account counts, weekly interview counts, and recent activity. |
| `GET` | `/api/dashboard/profile` | Student JWT | Read the authenticated student's profile. |
| `PUT` | `/api/dashboard/profile` | Student JWT | Update name, target role, education, experience level, location, and bio. Role, email, status, and password cannot be changed. |
| `GET` | `/api/dashboard/interviews?page=1&limit=20&sortBy=date&sortOrder=desc` | Student JWT | Paginated, sorted interview history. |
| `GET` | `/api/dashboard/resumes?page=1&limit=20&sortBy=date&sortOrder=desc` | Student JWT | Paginated resume history; no private file URLs are returned. |
| `POST` | `/api/dashboard/resumes` | Student JWT | Legacy metadata-only resume history endpoint. |
| `POST` | `/api/resume/analyze` | Student JWT | Upload one PDF/DOCX and a `jobDescription` multipart field; forwards the file privately to FastAPI and stores analysis metadata/results. |
| `GET` | `/api/resume/history?page=1&limit=10` | Student JWT | Paginated analysis history scoped to the authenticated student. |
| `GET` | `/api/resume/:id` | Student JWT | Read one owned analysis; other users' records return `404`. |
| `GET` | `/api/resume/:id/report` | Student JWT | Generate and download the saved report as a PDF; other users' records return `404`. |
| `DELETE` | `/api/resume/:id` | Student JWT | Delete one owned analysis history record. |
| `GET` | `/api/dashboard/analytics` | Student JWT | Interview score trends, score history, available skill scores, and activity totals. |
| `GET` | `/api/dashboard/activity?limit=20` | Student JWT | Recent stored interview, resume, and coding activity. |
| `GET` | `/api/health` | Public | API and MongoDB connection state. |

Example contact request:

```http
POST /api/contact
Content-Type: application/json

{
  "name": "Riya Shah",
  "email": "riya@example.com",
  "subject": "Platform question",
  "message": "How can I prepare for a technical interview?"
}
```

Example overview response when no activity exists:

```json
{
  "success": true,
  "message": "Request completed.",
  "data": {
    "student": { "id": "...", "name": "Riya Shah", "targetRole": "Frontend Developer" },
    "stats": {
      "totalInterviews": 0,
      "completedInterviews": 0,
      "averageInterviewScore": null,
      "scoredInterviews": 0,
      "completedResumeAnalyses": 0,
      "codingProblemsSolved": 0
    },
    "progress": {
      "interviewsCompletedThisWeek": 0,
      "interviewsCompletedPreviousWeek": 0,
      "weeklyInterviewChange": 0
    },
    "recentActivity": []
  }
}
```

## Data and current module limits

The `User` schema is the shared auth integration point. Interviews, resume analyses, coding submissions, contacts, newsletter subscribers, and coding problems use their own Mongoose models and indexed user references where appropriate. Activity is built from those records; it has no duplicate activity collection. Resume routes reuse the existing student JWT middleware and set `userId` from `req.user`; client-supplied user identifiers are ignored.

Interview creation/evaluation and coding submission modules do not yet write records, so their dashboard values remain zero until those modules are connected. Resume uploads are held in memory with a 5 MiB limit and PDF/DOCX signature checks, sent to the private FastAPI service, and not written to disk or MongoDB. MongoDB stores the safe file name, the three separate student scores and their bounded evidence counts, the ATS proxy and model diagnostics, job suitability, bounded guidance, short evidence excerpts, and owner reference; it does not store the resume file, full extracted resume text, or full job description. Email addresses and phone numbers are removed from generated evidence excerpts. The generic `score` remains null and is never used to combine these separate outputs. The Python endpoints require the shared service token and should only be bound to loopback or a private service network.

New analyses expose Resume Quality, Job Match, and Skill Readiness separately. Resume Quality checks for common sections and contact information; Job Match is the detected job-skill phrase overlap; Skill Readiness checks for those job skills under Projects or Experience. A separate ATS score proxy is estimated from resume text alone and is displayed with a warning about its validation error; it is not job compatibility and is not combined with the three student scores. The broader Job Suitability score is also separate: it is weighted evidence coverage, with required skills worth 3 points, preferred skills 1 point, and each responsibility, experience, or education requirement 2 points; a partial responsibility match earns half credit. The report shows “Not enough evidence” instead of a percentage when the JD contains no assessable requirements. Matching uses a curated categorized skill dictionary and explicit aliases; “not detected” means the phrase was absent from extracted text and does not prove the student lacks the skill. Interview prompts, resume edits, and the preparation plan are built from the supplied JD and bounded resume evidence. These are estimates, not hiring decisions or proficiency tests.

The landing page currently has no contact or newsletter form, so the public submission endpoints are ready for the UI when those forms are added. The landing-page dashboard previews remain illustrative UI content.

The public submission limiter is in-process and keyed by request IP. A multi-instance deployment should replace it with a shared rate-limit store.

## Tests and builds

Run the authentication tests and the mocked dashboard/resume API suite:

```bash
npm test --prefix backend
npm run test:dashboard-api --prefix backend
```

The dashboard/resume API suite uses in-memory Mongoose model doubles and a local FastAPI-shaped test server; it does not need live MongoDB. It checks owner-scoped PDF report delivery. `npm run test:resume-e2e --prefix backend` starts the local FastAPI service on loopback, uploads a synthetic DOCX through Express, and verifies model inference plus persisted, owner-scoped history using an isolated temporary MongoDB database. This requires `resume-analyzer/.venv`, local model artifacts, and local MongoDB; it does not use the application's configured database.

Build the frontend:

```bash
npm run build --prefix frontend
```
