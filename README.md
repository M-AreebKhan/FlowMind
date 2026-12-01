# 🚀 FlowMind — Smart Workflow & Task Optimization System

FlowMind is a full-stack workflow management application designed to streamline task management, visualize dependencies, and optimize task execution using Data Structures and Algorithms (DSA).

## 🌐 Live Demo

**[Launch FlowMind](https://flow-mind-xi.vercel.app)**

**[Backend API Documentation](https://flowmind-backend-rho.vercel.app/docs)**

## ✨ Key Features

- Interactive task management dashboard
- Create, update, search, and delete tasks
- Priority-based smart task scheduling
- Interactive dependency graph visualization
- Circular dependency detection
- Workflow optimization
- Binary Search Tree-based task search
- Linked List-based activity history
- Stack-based undo functionality
- Cloud-hosted PostgreSQL database
- Responsive user interface

## 🛠️ Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | Next.js, React.js, TypeScript |
| Styling | Tailwind CSS, Lucide Icons |
| Graph Visualization | React Flow |
| Backend | Python, FastAPI |
| ORM | SQLAlchemy |
| Database | Neon PostgreSQL, SQLite (Local) |
| Deployment | Vercel |
| Version Control | Git & GitHub |
| Project Management | Jira, Scrum |

## 🧠 Data Structures & Algorithms

| Data Structure / Algorithm | Implementation |
|---|---|
| Graph | Task dependency modeling |
| Adjacency List | Graph representation |
| Topological Sort | Valid task execution order |
| Min Heap | Priority-based task scheduling |
| Cycle Detection | Invalid workflow detection |
| Stack | Undo functionality |
| Singly Linked List | Activity history |
| Binary Search Tree | Task searching and traversal |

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
```

## 📂 Project Structure

```text
FlowMind/
├── backend/
│   ├── main.py
│   ├── algorithms.py
│   └── requirements.txt
├── frontend/
│   ├── public/
│   ├── src/
│   │   └── app/
│   │       ├── graph/
│   │       ├── scheduler/
│   │       └── page.tsx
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

The backend uses SQLite locally and supports Neon PostgreSQL through the DATABASE_URL environment variable.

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

This project is currently intended for educational and portfolio demonstration purposes. Authentication is not yet implemented, so only sample task data should be used. Activity history is maintained in memory and may reset in serverless deployments.

---

Built with a passion for software engineering, problem-solving, and full-stack development.
