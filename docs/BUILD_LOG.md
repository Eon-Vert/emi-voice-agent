# Build Log

---
Step 1: Confirm developer toolkit
Phase: 0
Time taken: ~10 min
Cost: ₹0
What I did (exact commands, files created, settings changed):
  node -v (v25.2.1), npm -v (11.6.2), git --version (2.54.0), gh auth status (two accounts: Eon-Vert active, Swankymonkey inactive). No files created.
Why:
  Every later step depends on Node (runs the app), npm (installs libraries), Git (versions code) and GitHub (stores code, triggers Vercel deploys).
Concept learned:
  Node runs JS on servers; npm installs packages; Git snapshots code; GitHub + Vercel = CI/CD (push → auto-deploy). gh stores its login token in the macOS Keychain.
What went wrong and how I fixed it:
  Nothing. Noted Node 25 is a "Current" release while Vercel runs 22/24 LTS.
Decision made and the trade-off:
  Keep Node 25 instead of installing a version manager: less setup, small risk of laptop-vs-Vercel differences. Use Eon-Vert as the project's GitHub account.
Interview talking point (one sentence):
  "Before building, I pinned down the toolchain and noted the runtime-version gap between local and production, a classic source of 'works on my machine' bugs."
---

---
Step 2: Create the Next.js app
Phase: 0
Time taken: ~20 min
Cost: ₹0
What I did (exact commands, files created, settings changed):
  cd ~
  npx create-next-app@latest emi-voice-agent --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm --no-agent-feedback --yes
  cd ~/emi-voice-agent && npm run dev → http://localhost:3000 shows the Next.js welcome page.
Why:
  Next.js holds the frontend (mic UI, transcript) and backend (API routes that hold secret keys) in one project, and deploys to Vercel with almost no setup.
Concept learned:
  Frontend vs backend; API routes = server code next to the UI; TypeScript catches bugs before runtime; localhost = my machine only.
What went wrong and how I fixed it:
  Ran `npm run dev` from my home folder → "ENOENT … package.json". npm looks for package.json in the current folder. Fixed with `cd ~/emi-voice-agent` first.
Decision made and the trade-off:
  One full-stack Next.js app instead of a separate frontend and backend: simpler, one deploy, but tied to serverless limits (no long-lived connections), so voice is turn by turn.
Interview talking point (one sentence):
  "I chose a single full-stack Next.js app so the UI and the secrets-holding API live together, accepting serverless limits that push v1 to turn-by-turn voice."
---

---
Step 3: Push the code to a private GitHub repo
Phase: 0
Time taken: ~20 min
Cost: ₹0
What I did (exact commands, files created, settings changed):
  cd ~/emi-voice-agent
  mv emi-voice-agent ~/.Trash/
  gh repo create emi-voice-agent --private --source=. --remote=origin --push
  git config user.email "142684624+Eon-Vert@users.noreply.github.com"
  git commit --amend --reset-author --no-edit && git push --force-with-lease
  Result: private repo github.com/Eon-Vert/emi-voice-agent, commit attributed to Eon-Vert.
Why:
  Vercel deploys from GitHub; GitHub is also backup and version history.
Concept learned:
  Local vs remote ("origin"); commit = local snapshot, push = upload; .gitignore keeps .env* out of Git. Authentication (gh token decides who may push) is separate from attribution (git user.email decides who is shown as author).
What went wrong and how I fixed it:
  1) A stray duplicate project was nested inside the project; moved it to Trash before the first push.
  2) Commit showed Swankymonkey as author although Eon-Vert pushed: the global git email belongs to Swankymonkey. Set a repo-only no-reply email and re-stamped the commit.
Decision made and the trade-off:
  Private repo now, public later after a secrets check: safety over portfolio visibility.
Interview talking point (one sentence):
  "I separated who can push from who is recorded as author, and kept the repo private with .env files ignored from day one."
---
