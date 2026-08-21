# Contributing to GitAnatomy

Thanks for considering a contribution. Here's how to get started.

## Getting Started

1. Fork the repository
2. Clone your fork locally
3. Open `index.html` in a browser — no build step needed

## Development

GitAnatomy is a pure client-side app. The codebase is organized as:

| File | Purpose |
|------|---------|
| `index.html` | App shell, input form, tab navigation |
| `style.css` | All styling (dark theme, responsive) |
| `analyzer.js` | GitHub API calls, orchestration, URL parsing |
| `parsers.js` | Schema extraction from SQL, Prisma, TypeORM, etc. |
| `renderer.js` | Tab content generation, export functions |

## Code Style

- Use `const`/`let` (never `var`)
- Functions should be short and single-purpose
- Add comments for non-obvious regex patterns
- Keep the app zero-dependency (no npm packages in production)

## Branching

- `main` — stable, deployed to GitHub Pages
- Feature branches: `feature/<description>`
- Bug fixes: `fix/<description>`

## Pull Request Process

1. Create a feature branch from `main`
2. Make your changes
3. Test with at least 2-3 different GitHub repos (public + enterprise if possible)
4. Open a PR with a clear description of what changed and why
5. Include screenshots if the change is visual

## Reporting Issues

Open a GitHub Issue with:
- The GitHub URL you tried to analyze
- What you expected vs. what happened
- Browser and OS version

## Areas for Contribution

- Additional schema parsers (e.g., Alembic migrations, Knex, Drizzle)
- Improved type inference for SQL expressions
- Export format improvements
- Accessibility enhancements
- Performance optimization for large repos
