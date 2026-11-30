# GIT_GUIDE.md

Remote: `https://github.com/Andres-1109/biocost`

## Stage 1 — Monorepo Scaffolding & Shared Infrastructure

### Branch
```
git init
git remote add origin https://github.com/Andres-1109/biocost.git
git checkout -b feat/stage-1-monorepo-scaffolding
```

### Commits
```
git add package.json package-lock.json .gitignore .prettierrc apps/backend/package.json apps/backend/nest-cli.json apps/backend/tsconfig*.json apps/backend/vitest.config*.ts apps/backend/eslint.config.mjs apps/backend/.prettierrc apps/frontend
git commit -m "chore: scaffold monorepo with backend and frontend apps"

git add docker-compose.yml apps/backend/.env.example apps/backend/src/config apps/backend/src/database apps/backend/src/app.module.ts apps/backend/src/modules/health apps/backend/src/common/entities
git commit -m "chore: configure TypeORM, Docker Compose, and environment variables"

git add apps/backend/src/common/filters apps/backend/src/common/interceptors apps/backend/src/main.ts apps/backend/test
git commit -m "feat: add global response interceptor and exception filter"

git add apps/frontend/src/lib apps/frontend/.env.example
git commit -m "feat: add shared frontend HTTP client with timeout and retry"

# Brand identity addendum (INSTRUCTIONS.md Section 15)
git add .
git commit -m "feat: add Biocost visual identity (palette, fish spinner, bubble background, logo)"
```

### Push
```
git push -u origin feat/stage-1-monorepo-scaffolding
```

### Merge to main
```
# Create PR on GitHub, then:
git checkout main
git pull origin main
```
