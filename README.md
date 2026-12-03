# InterviewVerse AI — AI-Powered Interview Preparation Platform

An end-to-end, AI-powered interview preparation platform engineered for engineering students and fresh graduates. Practice role-based technical and behavioral interviews, solve coding challenges in an integrated editor, analyze your resume against industry ATS standards, and track your performance growth over time.

---

## 🚀 Key Modules
1. **User Authentication & Profile Management:** Secure sign-in, registration, candidate target role selection, and session management.
2. **AI Mock Interviews:** Dynamic, role-specific technical and behavioral questions generated in real-time.
3. **AI Answer Evaluation:** STAR-methodology feedback, granular scoring (0–100), identifying strengths and areas of improvement.
4. **Coding Practice Workspace:** In-browser coding challenges by difficulty with AI-assisted review.
5. **Smart Resume Analyzer:** PDF/DOCX parsing, job suitability matching, evidence-based resume suggestions, and role-specific preparation guidance.
6. **Performance Analytics:** Comprehensive dashboards tracking skill progress, accuracy rates, and preparation history.
7. **Admin Management Hub:** Oversight over user metrics, question pools, and platform utilization.

---

## 🛠️ Technology Stack
- **Frontend:** React 19, Vite, React Router DOM, Lucide React, Token-based CSS Design System
- **Backend:** Node.js, Express 5, Mongoose ODM, JWT, bcryptjs
- **Database:** MongoDB
- **AI Microservice:** Python, FastAPI, Groq API (Llama 3 / Mixtral)

---

## 📂 Repository Structure
```
Interview_Verse_AI/
├── frontend/             # React + Vite frontend application
│   ├── src/
│   │   ├── components/   # Common, landing, and layout components
│   │   ├── pages/        # Public, auth, student, and admin views
│   │   ├── styles/       # CSS tokens, reset, and global styles
│   │   ├── App.jsx       # Root router
│   │   └── main.jsx      # React entry point
├── backend/              # Node.js + Express backend service
├── ai-services/          # Python + FastAPI AI microservice (Groq API)
└── docs/                 # System architecture, database schemas, and API documentation
```

---

## 💻 Getting Started

### Prerequisites
- Node.js (v18 or higher)
- npm or pnpm

### Frontend Setup
```bash
# Navigate to frontend directory
cd frontend

# Install dependencies
npm install

# Start development server
npm run dev
```

Visit [http://localhost:5173](http://localhost:5173) in your browser.

---

## 📚 Documentation
- [System Architecture](docs/architecture/SYSTEM_ARCHITECTURE.md)
- [Database Schema Design](docs/database/SCHEMA_DESIGN.md)
- [Application Pages & Routes](docs/api/ROUTES_AND_PAGES.md)

## Backend API

See [backend setup, environment variables, auth integration, and endpoint documentation](backend/README.md).

## Running the Resume Analyzer

The analyzer page needs the frontend, Node API, MongoDB, and private Python service. Starting Vite alone only starts the UI; it cannot process an upload.

1. Start MongoDB and configure `backend/.env` using `backend/.env.example`. Set `MONGODB_URI`, the JWT secret used by your auth service, and a strong `RESUME_ANALYZER_SERVICE_TOKEN`.
2. Copy `resume-analyzer/.env.example` to `resume-analyzer/.env` and set the same `RESUME_ANALYZER_SERVICE_TOKEN` value.
3. In three terminals, run:

```powershell
# Terminal 1: private analyzer
cd resume-analyzer
.\.venv\Scripts\python.exe -m uvicorn api.main:app --host 127.0.0.1 --port 8000

# Terminal 2: Node API (from the repository root)
npm run dev --prefix backend

# Terminal 3: frontend (from the repository root)
npm run dev --prefix frontend
```

Check `http://127.0.0.1:8000/health` and `http://localhost:5000/api/health` before analyzing a resume. Sign in through the Node API and use the returned access token; resume analysis requires a valid JWT signed with the configured `JWT_SECRET`.
