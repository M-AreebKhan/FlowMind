# 🎓 FlowMind — Smart Study Planner

FlowMind is a full-stack study planner for university students. Add the topics you need to study, link their prerequisites ("study Recursion before Trees"), and FlowMind uses Data Structures and Algorithms (DSA) to plan the best order to study them in, shows your critical path, and has an AI study coach you can chat with.

## 🌐 Live Demo

**[Launch FlowMind](https://flow-mind-xi.vercel.app)**

**[Backend API Documentation](https://flowmind-backend-rho.vercel.app/docs)**

## ✨ Key Features

- **Today** page: what to study next, study hours left, deadlines this week, progress
- Study topics with a course, study hours, deadline and priority
- Prerequisite graph you can draw by dragging between topics
- Smart study plan: prerequisites first, then the earliest deadline (min-heap)
- **Critical path**: the longest prerequisite chain, highlighted on the graph
- Circular prerequisite detection (loops shown in red)
- Find any topic by ID with a Binary Search Tree (shows the search path)
- Activity timeline stored in a linked list, undo with a stack
- **AI study coach** (OpenAI): ask what to study next, about deadlines, or to explain a topic
- One-click sample DSA study plan for demos
- Three colour themes (Midnight, Daylight, Ocean), works on phones
- Cloud-hosted PostgreSQL database

## 🧭 How to Use FlowMind

The app has three pages, in the order you use them:

| Page | What you do there |
|---|---|
| **Today** | See the next topics to study (press **Start** / **Done**), hours left, deadlines and recent activity. Empty? Press **Load sample plan** |
| **Topics** | Add topics, set them to Not started / Studying / Done, delete them, and find any topic by ID |
| **Study Path** | 1. Link prerequisites with arrows ("study A before B") → 2. Generate the plan → 3. Study from top to bottom |

The **Ask AI** button (bottom right, on every page) opens the study coach. It knows your topics and plan, and can mark a topic as started or finished when you tell it.

If two topics wait for each other (a loop), the scheduler detects the cycle and marks them red on the graph. Press **Undo** to go back.

## 🛠️ Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | Next.js, React.js, TypeScript |
| Styling | Tailwind CSS, Lucide Icons |
| Graph Visualization | React Flow |
| AI Assistant | OpenAI Agents SDK |
| Backend | Python, FastAPI |
| ORM | SQLAlchemy |
| Database | Neon PostgreSQL, SQLite (Local) |
| Deployment | Vercel |
| Version Control | Git & GitHub |
| Project Management | Jira, Scrum |

## 🧠 Data Structures & Algorithms

| Data Structure / Algorithm | Implementation | Code | Where you see it |
|---|---|---|---|
| Graph | Topics and their prerequisites | `backend/algorithms.py` → `build_graph` | Study Path, step 1 |
| Adjacency List | Graph representation | `backend/algorithms.py` → `build_graph` | Study Path, step 1 |
| Topological Sort | Valid study order (Kahn's algorithm) | `backend/algorithms.py` → `smart_schedule` | Study Path step 2, Today → Study next |
| Min Heap | Earliest deadline first, then priority | `backend/algorithms.py` → `smart_schedule` | The plan order |
| Critical Path (DP) | Longest prerequisite chain, O(V + E) | `backend/algorithms.py` → `critical_path` | Orange path on the graph, "critical" tags |
| Cycle Detection | Impossible plans (loops) | `backend/algorithms.py` → `CircularDependencyError` | Red "In a loop" topics on the graph |
| Stack | Undo | `frontend/src/lib/stack.ts` (also `ActionStack` in `algorithms.py`) | Study Path, **Undo** button |
| Singly Linked List | Activity history | `backend/algorithms.py` → `ActivityLinkedList` | Today, **Recent activity** |
| Binary Search Tree | Find a topic by ID (balanced build) | `backend/algorithms.py` → `TaskBST` | Topics, **Find a topic by ID** (shows the search path) |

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
    B --> A[AI Study Coach]
    A -->|Agents SDK| O[OpenAI]
```

## 📂 Project Structure

```text
FlowMind/
├── backend/
│   ├── main.py                  # FastAPI routes + database
│   ├── algorithms.py            # DSA engine (all data structures & algorithms)
│   ├── chat/                    # AI study coach (OpenAI Agents SDK)
│   │   ├── config.py            # settings from backend/.env
│   │   ├── setup.py             # connects to OpenAI once at start-up
│   │   ├── coach.py             # the agent
│   │   ├── prompts.py           # its instructions (topics + study plan)
│   │   ├── tools.py             # set_topic_status tool
│   │   ├── guardrails.py        # blocks prompt-injection attempts
│   │   ├── retry.py             # retries rate-limited calls
│   │   └── service.py           # runs one chat turn, streams the reply
│   └── requirements.txt
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── app/
│   │   │   ├── layout.tsx       # wraps every page (sidebar + shared data + theme)
│   │   │   ├── page.tsx         # Today
│   │   │   ├── topics/          # Topics page (status, delete, BST search)
│   │   │   └── path/            # Study Path page (graph, undo, plan, critical path)
│   │   ├── components/          # sidebar, chat panel, dialog, UI pieces, graph
│   │   └── lib/                 # API client, types, stack, themes, sample plan, helpers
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

Without `OPENAI_API_KEY` the app works normally and the chat panel explains how to set it up. OpenAI bills per use.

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
