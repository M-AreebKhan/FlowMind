# 🎓 FlowMind — Student Workspace

FlowMind is a full-stack workspace for university students. Manage your **assignments**, let Data Structures and Algorithms (DSA) **plan** the best order to do them in, keep your **notes** in course folders (SE, ISL, DSA, ...), and let AI turn your notes into **study-notes PDFs**. An AI study coach is one click away on every page.

## 🌐 Live Demo

**[Launch FlowMind](https://flow-mind-xi.vercel.app)**

**[Backend API Documentation](https://flowmind-backend-rho.vercel.app/docs)**

## ✨ Key Features

- **Today**: what to do next, hours of work left, deadlines this week, progress
- **Assignments**: course, hours of work, deadline and priority; To do → In progress → Submitted
- **Plan**: draw prerequisites ("finish the design doc before the final report") and get the best order:
  prerequisites first, then the earliest deadline (min-heap), with the **critical path** highlighted
- **Notes**: a folder per course (SE, ISL and DSA are created for you, add more any time)
  - upload lecture **PDFs** or **type** notes
  - tick notes and press **Summarize with AI** to get a **study-notes PDF** (overview, key points,
    key terms, practice questions), saved in the same folder
  - every note opens or downloads as a PDF
  - **search all notes** with an inverted index
- **AI study coach** (OpenAI): ask what to work on next, about deadlines, or to explain course content
- Circular prerequisite detection, undo (stack), activity timeline (linked list), find by ID (BST)
- One-click sample assignments for demos, three colour themes, works on phones
- Everything (including PDFs) is stored in the database: SQLite locally, Neon PostgreSQL online

## 🧭 How to Use FlowMind

| Page | What you do there |
|---|---|
| **Today** | See what to do next (press **Start** / **Submit**), hours left, deadlines and recent activity. Empty? Press **Load sample assignments** |
| **Assignments** | Add assignments, set them to To do / In progress / Submitted, delete them, and find any assignment by ID |
| **Plan** | 1. Link prerequisites with arrows → 2. Generate the plan → 3. Work from top to bottom |
| **Notes** | Pick a course folder → **Upload PDF** or **Write note** → tick notes → **Summarize with AI** → open or download the PDF |

The **Ask AI** button (bottom right, on every page) opens the study coach. It knows your assignments, plan and course folders, and can mark an assignment as started or submitted when you tell it.

If two assignments wait for each other (a loop), the scheduler detects the cycle and marks them red on the graph. Press **Undo** to go back.

## 🛠️ Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | Next.js, React.js, TypeScript |
| Styling | Tailwind CSS, Lucide Icons |
| Graph Visualization | React Flow |
| AI Assistant | OpenAI Agents SDK (chat + study-note summaries) |
| PDFs | pypdf (read text), fpdf2 (create PDFs) |
| Backend | Python, FastAPI |
| ORM | SQLAlchemy |
| Database | Neon PostgreSQL, SQLite (Local) |
| Deployment | Vercel |
| Version Control | Git & GitHub |
| Project Management | Jira, Scrum |

## 🧠 Data Structures & Algorithms

| Data Structure / Algorithm | Implementation | Code | Where you see it |
|---|---|---|---|
| Graph | Assignments and their prerequisites | `backend/algorithms.py` → `build_graph` | Plan, step 1 |
| Adjacency List | Graph representation | `backend/algorithms.py` → `build_graph` | Plan, step 1 |
| Topological Sort | Valid order (Kahn's algorithm) | `backend/algorithms.py` → `smart_schedule` | Plan step 2, Today → Do next |
| Min Heap | Earliest deadline first, then priority | `backend/algorithms.py` → `smart_schedule` | The plan order |
| Critical Path (DP) | Longest prerequisite chain, O(V + E) | `backend/algorithms.py` → `critical_path` | Orange path on the graph, "critical" tags |
| Cycle Detection | Impossible plans (loops) | `backend/algorithms.py` → `CircularDependencyError` | Red "In a loop" assignments on the graph |
| Inverted Index (hash map) | Search all notes: word → notes | `backend/algorithms.py` → `InvertedIndex` | Notes, **Search all notes** |
| Stack | Undo | `frontend/src/lib/stack.ts` (also `ActionStack` in `algorithms.py`) | Plan, **Undo** button |
| Singly Linked List | Activity history | `backend/algorithms.py` → `ActivityLinkedList` | Today, **Recent activity** |
| Binary Search Tree | Find an assignment by ID (balanced build) | `backend/algorithms.py` → `TaskBST` | Assignments, **Find an assignment by ID** (shows the search path) |

Every DSA function in `backend/algorithms.py` has step-by-step comments, examples and its time complexity. Run the self-test to see each one work:

```bash
cd backend
python algorithms.py
```

## 🏗️ System Architecture

```mermaid
flowchart TD
    U[User] --> F[Next.js Frontend]
    F -->|REST API| B[FastAPI Backend]
    B --> D[DSA Engine]
    B --> S[SQLAlchemy ORM]
    S --> P[Neon PostgreSQL]
    D --> G[Graph and Topological Sort]
    D --> H[Priority Scheduling]
    D --> T[Binary Search Tree]
    D --> C[Critical Path]
    D --> I[Inverted Index]
    B --> N[Notes: folders, PDFs]
    N -->|summarize| O
    B --> A[AI Study Coach]
    A -->|Agents SDK| O[OpenAI]
```

## 📂 Project Structure

```text
FlowMind/
├── backend/
│   ├── main.py                  # FastAPI routes: assignments, plan, DSA, chat
│   ├── database.py              # tables (tasks, folders, notes) + database connection
│   ├── algorithms.py            # DSA engine (all data structures & algorithms)
│   ├── notes/                   # course folders and notes
│   │   ├── routes.py            # /folders, /notes, upload, summaries, search
│   │   ├── pdf_tools.py         # read text from PDFs, create PDFs
│   │   └── summarize.py         # AI study notes (OpenAI Agents SDK)
│   ├── chat/                    # AI study coach (OpenAI Agents SDK)
│   │   ├── config.py            # settings from backend/.env
│   │   ├── setup.py             # connects to OpenAI once at start-up
│   │   ├── coach.py             # the agent
│   │   ├── prompts.py           # its instructions (assignments, plan, folders)
│   │   ├── tools.py             # set_assignment_status tool
│   │   ├── guardrails.py        # blocks prompt-injection attempts
│   │   ├── retry.py             # retries rate-limited calls
│   │   └── service.py           # runs one chat turn, streams the reply
│   ├── .env.example             # copy to .env and add your OpenAI key
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── layout.tsx       # wraps every page (sidebar + shared data + theme)
│   │   │   ├── page.tsx         # Today
│   │   │   ├── assignments/     # Assignments page (status, delete, BST search)
│   │   │   ├── plan/            # Plan page (graph, undo, plan, critical path)
│   │   │   └── notes/           # Notes page (folders, upload, AI summaries, search)
│   │   ├── components/          # sidebar, chat panel, dialogs, UI pieces, graph
│   │   └── lib/                 # API client, types, stack, themes, sample data, helpers
│   └── package.json
├── .gitignore
└── README.md
```

## ⚙️ Local Installation

Clone the repository:

```bash
git clone https://github.com/M-AreebKhan/FlowMind.git
cd FlowMind
```

### Backend Setup

```bash
cd backend
python -m venv venv
```

Activate the virtual environment on Windows:

```powershell
.\venv\Scripts\Activate.ps1
```

Install dependencies and start the API:

```bash
pip install -r requirements.txt
uvicorn main:app --reload
```

Backend: http://localhost:8000

### Frontend Setup

Open a separate terminal from the project root:

```bash
cd frontend
npm install
npm run dev
```

Frontend: http://localhost:3000

## 🔗 Environment Variables

Frontend:

```env
NEXT_PUBLIC_API_URL=http://127.0.0.1:8000
```

For production, configure the deployed backend URL.

The backend uses SQLite locally and supports Neon PostgreSQL through the DATABASE_URL environment variable. Older databases get the new `hours` column added automatically at start-up.

Backend (AI study coach), in `backend/.env` locally or in the Vercel project settings:

```env
OPENAI_API_KEY=your-openai-key
OPENAI_MODEL=gpt-5.6-luna
```

Without `OPENAI_API_KEY` the app works normally; the chat and **Summarize with AI** explain how to set it up. OpenAI bills per use.

PDF uploads are limited to 4 MB (Vercel's request limit). Scanned PDFs without a text layer can be stored but not summarized or searched. Generated PDFs use a Latin font, so the AI writes Arabic terms in Latin letters (e.g. "Tawhid").

Never commit database credentials or private environment files.

## ☁️ Production Deployment

- Frontend: Vercel
- Backend: Vercel
- Database: Neon PostgreSQL
- GitHub-based automated deployments

## 📚 Learning Outcomes

- Full-stack application development
- REST API integration
- Practical implementation of DSA
- Cloud database integration
- AI integration with the OpenAI Agents SDK (streaming, tools, guardrails)
- TypeScript and production build debugging
- CORS configuration
- Environment variable management
- Agile software development

## 👨‍💻 Development Team

- Areeb Khan
- Saad Aslam

## 🎓 Academic Project

Developed as a university project combining Data Structures and Algorithms with Software Engineering principles.

## ⚠️ Demo Limitations

This project is currently intended for educational and portfolio demonstration purposes. Authentication is not yet implemented, so only sample data should be used. Activity history is kept in memory and may reset in serverless deployments. Prerequisites are saved in the browser, so they are per device.

---

Built with a passion for software engineering, problem-solving, and full-stack development.
