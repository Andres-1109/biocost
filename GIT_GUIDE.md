# GIT_GUIDE.md

Remote: `https://github.com/Andres-1109/biocost`

Branching model: feature branches (`feat/stage-N-*`) are created from `develop`
and merged into `develop` via PR. `main` only receives `develop` once, after all
12 stages are complete and tested (see "Final release" at the bottom).

## Stage 1 — Monorepo Scaffolding & Shared Infrastructure

### Branch (from develop)
```
# One-time bootstrap: develop did not exist, so it was created at the first
# commit (docs) and pushed before the Stage 1 branch.
git branch develop 7597c7b
git push -u origin develop

git checkout feat/stage-1-monorepo-scaffolding
```
For every later stage:
```
git checkout develop
git pull origin develop
git checkout -b feat/stage-N-short-name
```

### Commits
```
chore: scaffold monorepo with backend and frontend apps
chore: configure TypeORM, Docker Compose, and environment variables
feat: add global response interceptor and exception filter
feat: add shared frontend HTTP client with timeout and retry
feat: add Biocost visual identity (palette, fish spinner, bubble background, logo)
feat: add shadcn/ui component library mapped to the Biocost palette
chore: stop tracking generated AGENTS.md
docs: update git flow to develop-based branching
```

### Push
```
git push -u origin feat/stage-1-monorepo-scaffolding
```

### Merge into develop
```
# Create PR on GitHub targeting "develop" (NOT main), merge it, then:
gh pr create --base develop --head feat/stage-1-monorepo-scaffolding
gh pr merge --merge
git checkout develop
git pull origin develop
```

## Final release — develop → main
Only after Stage 12, with everything tested:
```
git checkout main
git pull origin main
git merge develop
git push origin main
```
