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

## Stage 2 — Shared Infrastructure: Email, File Storage, Audit Log, Encryption

### Branch (from develop)
```
git checkout develop
git pull origin develop
git checkout -b feat/stage-2-shared-infra
```

### Commits
```
git add apps/backend/package.json package-lock.json apps/backend/src/config/typeorm.config.ts apps/backend/src/database
git commit -m "chore: add TypeORM migration tooling and stage 2 dependencies"

git add apps/backend/src/common/encryption
git commit -m "feat: add AES-256-GCM encryption utility"

git add apps/backend/src/modules/audit-log
git commit -m "feat: add audit log module"

git add apps/backend/src/modules/email
git commit -m "feat: add Resend email module"

git add apps/backend/src/modules/file-storage
git commit -m "feat: add Cloudflare R2 file storage module with presigned URLs"

git add apps/backend/src/app.module.ts apps/backend/src/config/env.validation.ts apps/backend/.env.example
git commit -m "feat: register shared infrastructure modules and validate their env"

git add apps/frontend
git commit -m "feat: add reusable frontend file upload component"

git add GIT_GUIDE.md INSTRUCTIONS.md
git commit -m "docs: update git guide for stage 2"

git add apps/backend/src
git commit -m "style: format backend sources with prettier"

# Storage provider switched from Cloudflare R2 to Backblaze B2 (private bucket)
git add apps/backend/.env.example apps/backend/src/config/env.validation.ts apps/backend/src/modules/file-storage apps/frontend/src
git commit -m "refactor: move file storage to a private Backblaze B2 bucket with presigned reads"

git add INSTRUCTIONS.md STAGES.md
git commit -m "docs: switch storage provider from Cloudflare R2 to Backblaze B2"

git add GIT_GUIDE.md
git commit -m "docs: record stage 2 verification in git guide"
```

### Verification (done before merging)
- Backblaze B2: real PDF uploaded through the presigned PUT URL, read back
  through a presigned GET URL with identical bytes; unsigned read rejected
  (401), confirming the bucket is private.
- Resend: real password-reset test email sent (onboarding@resend.dev sender).
- Audit log: entry written to Postgres and read back.
- Encryption: AES-256-GCM round-trip with the configured ENCRYPTION_KEY.
- Backend unit tests (23) and e2e (2), lint and build for both apps.

### Push
```
git push -u origin feat/stage-2-shared-infra
```

### Merge into develop
```
gh pr create --base develop --head feat/stage-2-shared-infra
gh pr merge --merge
git checkout develop
git pull origin develop
```

### Migrations (from this stage on)
```
npm run migration:generate -w backend -- src/database/migrations/<Name>
npm run migration:run -w backend      # also runs automatically on app boot
npm run migration:revert -w backend
```

## Final release — develop → main
Only after Stage 12, with everything tested:
```
git checkout main
git pull origin main
git merge develop
git push origin main
```
