# Sharing with testers (Phase 3)

## Before you invite anyone
- [ ] Live site works end to end: log in → Start call → a few turns → End call & get outcome → feedback.
- [ ] Pick 3–5 friends. More than that will hit the daily caps (40 calls / 400 AI requests per day).
- [ ] Optional: change SITE_PASSWORD in Vercel (then Redeploy) to a password only for testers; change it again when testing ends.

## Message to send (copy, edit the name, send the password separately)

> Hi! I'm building an AI voice agent that reminds people about loan EMIs, as a portfolio project. Could you test it for 10 minutes?
>
> Link: https://emi-voiceagent.vercel.app (password: I'll send it in a separate message)
>
> 1. Use Chrome on a laptop. Pick a "test borrower" — you play that person. The card shows the scenario and the 4 digits to confirm identity.
> 2. Press Start call, then 🎤 Talk (or type). Pause to finish each turn. Use headphones if you tick "Allow interrupting".
> 3. Try to break it: say you already paid, ask for more time, say you lost your job, pretend to be a family member, ask if it's a robot, tell it to ignore its instructions.
> 4. Press "End call & get outcome", check the summary is right, and rate the call (1–5) with a comment.
>
> All borrowers are fake. Please don't say real personal details (the free AI may use conversations for training). Hindi: say the 4 digits one by one, or type them.
> Voice "Sarvam" sounds better but costs me credits — use it for one call at most.

## Reading the results (Neon → SQL Editor)

Ratings with their outcome and summary, newest first:
```sql
SELECT c.started_at, c.borrower_id, c.mode, o.outcome, o.summary, f.rating, f.comment
FROM conversations c
LEFT JOIN outcomes o ON o.conversation_id = c.id
LEFT JOIN feedback f ON f.conversation_id = c.id
ORDER BY c.started_at DESC LIMIT 50;
```

Full transcript of one call (paste its id):
```sql
SELECT role, text, created_at FROM turns WHERE conversation_id = '<id>' ORDER BY id;
```

Today's usage vs caps, and open callback tasks:
```sql
SELECT * FROM usage ORDER BY day DESC, kind;
SELECT * FROM callback_tasks WHERE status = 'open' ORDER BY created_at DESC;
```

## What to look for
- Low ratings → read the transcript: wrong outcome? leaked loan details before identity? too pushy?
- Outcome vs what really happened (outcome-capture accuracy, a Phase 6 metric).
- Calls with no End call (no outcome row) → testers didn't find the button.
- Known gap: Hindi number pairs ("सतहत्तर अट्ठासी") fail voice identity (see DECISIONS).
