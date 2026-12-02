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
8. Create `.env.local` in the project with `SITE_PASSWORD=<password>` (never commit it).
9. `echo '!.env.example' >> .gitignore && printf 'SITE_PASSWORD=\n' > .env.example`
10. `git check-ignore -v .env.local` → must print the `.env*` rule.
11. `git add -A && git commit -m "Add env template and project docs" && git push`
12. Browser GitHub login = Eon-Vert → vercel.com/signup (Hobby, Continue with GitHub) → GitHub app on "Only select repositories: emi-voice-agent" → Import → add env var SITE_PASSWORD → Deploy.
13. aistudio.google.com → Get API key → add `GEMINI_API_KEY=` to `.env.local`, Vercel env vars, and (empty) to `.env.example`. Model: `gemini-3.5-flash-lite`.
14. Test: `set -a; source .env.local; set +a; curl -s "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent" -H "x-goog-api-key: $GEMINI_API_KEY" -H "Content-Type: application/json" -d '{"contents":[{"parts":[{"text":"Say hello"}]}]}'`
