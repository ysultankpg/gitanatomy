# GitAnatomy Architecture

## Overview

GitAnatomy is a client-side single-page application that analyzes GitHub repositories using the GitHub REST API v3. No backend server is required.

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────┐
│                    Browser (Client)                       │
├─────────────────────────────────────────────────────────┤
│                                                          │
│  index.html ──→ App Shell (form, tabs, navigation)      │
│       │                                                  │
│       ├── analyzer.js                                    │
│       │    ├── parseGitHubURL()    URL parsing           │
│       │    ├── analyzeRepo()       Orchestration         │
│       │    ├── scanDataDictionary() Schema extraction    │
│       │    └── fetchJSON()         API calls             │
│       │                                                  │
│       ├── parsers.js                                     │
│       │    ├── parseSQL()          SQL DDL/DML           │
│       │    ├── parsePrisma()       Prisma models         │
│       │    ├── parseSQLAlchemy()   Python ORMs           │
│       │    ├── parseTypeORM()      TS decorators         │
│       │    └── inferSQLType()      Type inference        │
│       │                                                  │
│       ├── renderer.js                                    │
│       │    ├── overview()          Repo summary          │
│       │    ├── structure()         File tree             │
│       │    ├── insights()          Health score          │
│       │    ├── dictionary()        Data dictionary       │
│       │    └── export functions    JSON/CSV/MD/SQL       │
│       │                                                  │
│       └── style.css                                      │
│            └── Dark/light theme (prefers-color-scheme)   │
│                                                          │
└────────────────────────┬────────────────────────────────┘
                         │ HTTPS (fetch)
                         ▼
┌─────────────────────────────────────────────────────────┐
│              GitHub REST API v3                           │
│                                                          │
│  /repos/{owner}/{repo}              Metadata             │
│  /repos/{owner}/{repo}/languages    Language breakdown   │
│  /repos/{owner}/{repo}/git/trees    File tree            │
│  /repos/{owner}/{repo}/contents     File content         │
│  /repos/{owner}/{repo}/commits      Commit history       │
│  /repos/{owner}/{repo}/contributors Top contributors     │
│  /repos/{owner}/{repo}/pulls        Pull requests        │
│  /repos/{owner}/{repo}/branches     Branch list          │
│  /repos/{owner}/{repo}/releases     Release history      │
│                                                          │
└─────────────────────────────────────────────────────────┘
```

## Data Flow

1. User pastes a GitHub URL
2. `parseGitHubURL()` extracts host, owner, repo, branch, and optional subpath
3. `analyzeRepo()` orchestrates parallel API calls with progress tracking
4. File contents are fetched and passed to `parsers.js` for schema extraction
5. Results are rendered into tabs by `renderer.js`
6. Everything stays in memory — no data persists between sessions

## Key Design Decisions

- **Zero dependencies** — no npm packages, no build step, instant deployment
- **Enterprise support** — auto-detects API base URL from the hostname
- **Subfolder scoping** — paste a subfolder URL to limit analysis scope
- **Database-agnostic type inference** — works with Snowflake, PostgreSQL, MySQL, etc.
- **Progressive loading** — shows progress as each API call completes
