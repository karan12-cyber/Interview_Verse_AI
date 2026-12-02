# InterviewVerse AI API

Express 5 and Mongoose API for public landing-page submissions and the authenticated student dashboard.

## Setup

Requirements: Node.js 18 or later, npm, and a reachable MongoDB database.

1. Copy `.env.example` to `.env` and set `MONGODB_URI` and `JWT_SECRET`.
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
| `CORS_ORIGIN` | Allowed frontend origin(s), comma separated |
| `VITE_API_URL` | Frontend API base URL, including `/api` |

Do not commit `.env`. The example file contains placeholders only.

## Authentication contract

Authentication is handled by a separate team. This API does not implement login, registration, OTP, or password routes. All `/api/dashboard/*` routes require `Authorization: Bearer <token>`. The middleware verifies the JWT using `JWT_SECRET`, accepts a user identifier in `sub`, `userId`, `id`, or `_id`, and loads an active student from MongoDB. It uses `backend/src/models/User.js` as the shared user schema. The auth implementation should use the same collection/schema and token contract. Password hashes and OTP fields are excluded from normal reads.

The current frontend auth service still has demo-token fallbacks. Those tokens are intentionally rejected by the API; dashboard data is available after the auth work returns a valid backend-signed JWT.

## API routes

Successful responses have the shape `{ "success": true, "message": "...", "data": ... }`. Errors have `{ "success": false, "error": { "code": "...", "message": "..." } }`, with `details` for field validation errors.

| Method | Endpoint | Access | Behavior |
| --- | --- | --- | --- |
| `POST` | `/api/contact` | Public | Validate and store name, email, subject, and message. Rate limited. |
| `POST` | `/api/newsletter/subscribe` | Public | Normalize and store an email; duplicate subscriptions return `409`. Rate limited. |
| `GET` | `/api/public/stats` | Public | Count students, completed interviews, and published coding problems. |
| `GET` | `/api/dashboard/overview` | Student JWT | Return profile summary, real account counts, weekly interview counts, and recent activity. |
| `GET` | `/api/dashboard/profile` | Student JWT | Read the authenticated student's profile. |
| `PUT` | `/api/dashboard/profile` | Student JWT | Update name, target role, education, experience level, location, and bio. Role, email, status, and password cannot be changed. |
| `GET` | `/api/dashboard/interviews?page=1&limit=20&sortBy=date&sortOrder=desc` | Student JWT | Paginated, sorted interview history. |
| `GET` | `/api/dashboard/resumes?page=1&limit=20&sortBy=date&sortOrder=desc` | Student JWT | Paginated resume history; no private file URLs are returned. |
| `POST` | `/api/dashboard/resumes` | Student JWT | Save the local analyzer's file name and estimated score to the student's history. No file is uploaded. |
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

The `User` schema is the shared auth integration point. Interviews, resume analyses, coding submissions, contacts, newsletter subscribers, and coding problems use their own Mongoose models and indexed user references where appropriate. Activity is built from those records; it has no duplicate activity collection.

Interview creation/evaluation and coding submission modules do not yet write records, so their dashboard values remain zero until those modules are connected. Resume analysis currently runs in the browser. Only its file name and explicitly local estimated score are saved; resume files, extracted text, and private URLs are not sent to the API. A saved client score is not used as an interview evaluation score.

The landing page currently has no contact or newsletter form, so the public submission endpoints are ready for the UI when those forms are added. The landing-page dashboard previews remain illustrative UI content.

The public submission limiter is in-process and keyed by request IP. A multi-instance deployment should replace it with a shared rate-limit store.

## Tests and builds

Run backend endpoint tests (mocked model calls; no live MongoDB needed):

```bash
npm test --prefix backend
```

Build the frontend:

```bash
npm run build --prefix frontend
```
