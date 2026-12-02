# Rebuild Runbook

Exact steps only. Updated at the end of each phase.

## Phase 0: Setup (in progress)

1. Check tools: `node -v`, `npm -v`, `git --version`, `gh auth status` (active account = the one that should own the repo; switch with `gh auth switch`).
2. `cd ~`
3. `npx create-next-app@latest emi-voice-agent --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm --no-agent-feedback --yes`
4. `cd ~/emi-voice-agent`
5. `git config user.email "142684624+Eon-Vert@users.noreply.github.com"`
6. `git commit --amend --reset-author --no-edit`
7. `gh repo create emi-voice-agent --private --source=. --remote=origin --push`
