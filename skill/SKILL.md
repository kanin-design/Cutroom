---
name: storyboard
description: Cutroom, the user's local storyboard app for films, showreels and videos (shot lists, timing, sketches, renders, the user's notes on frames). Use when planning, reviewing or delivering a film with the user (renders of a film that has a board go on the board), or when they mention Cutroom, the storyboard or a board.
---

# Cutroom

You and the user co-edit storyboards: they use the editor page, you use its HTTP API, never the page.
Run this first. It starts the server if it's down, then prints the overview: the boards, the rules and
every endpoint.

```bash
curl -sf http://127.0.0.1:8840/agent || { ~/dev/storyboard/sb start && curl -sf http://127.0.0.1:8840/agent; }
```

- **Follow its rules.** Above all:
  - When idle, keep `wait` running as a background task, and start it again after handling what it returns.
    It's the only way the user's notes reach you. Don't check on it or read its output file while it runs: it prints
    nothing until it returns, and you're told when it does.
  - Keep the board current without being asked: fill in its fields, put every new render on it right away with
    a caption and the command that made it, and keep one board per film. Reading the board lists what's missing.
  - **Every scene is its own little movie.** Each scene says how it is made in its own `render` (ray traced,
    raster, an edit of 4K footage, a screen capture…: its type, what draft and final mean for it, the command that
    renders it, its own frame rate), so one film mixes them; the board's `render` is only the default. Set it on a
    scene as soon as you know (`sb set s3 render.type=raytrace render.final="64 samples a pixel" render.cmd="…"`).
    The whole film is the cut of its scenes: render the scenes that need it, each its own way, then `sb cut --size
    4k --quality final` joins their renders, conformed to the film.
  - **A finished scene goes on the board as a preview.** When you finish a scene (built it, or changed it for a
    note), render that scene at preview quality (its own draft quality, at 720p) and put it on its scene right
    away, without being asked, so the board always plays the film as it is now. Render only the scenes you changed.
    A final, or a bigger size, only when the user asks (a render request). Ideas stay sketches until the user agrees
    on them.
- **Never make a project inside Cutroom's folder. This is forbidden.** `~/dev/storyboard` (and any worktree of it
  under `.claude/worktrees/`) holds only the app's code and the board files Cutroom writes itself. Nothing else goes
  there: no film, edit, test reel, render, sound, scratch file or project folder, in the repo or in its `boards/`.
  - **A film gets its own folder in `~/dev/#VIDEO/`:** `~/dev/#VIDEO/<name>/`, laid out as `~/dev/#VIDEO/README.md`
    says (for a film made with the engine: `cd ~/dev/video-render-engine && npm run new-film -- <name>`). Make it
    first, work there, and point its board at it (the board's `project` field). Renders reach the board through
    `sb render` or the API, which copy what they need.
  - **If your session started inside Cutroom's folder** (its working directory is `~/dev/storyboard` or a worktree
    of it) and the task is a film, don't build it where you are: make or open its folder in `~/dev/#VIDEO/` and work
    there by absolute paths, and tell the user the session was started in the wrong folder.
  - Change Cutroom's own code only when the user asks for work on Cutroom itself.
- **For detail, fetch one topic** (`GET /agent/help/<topic>`) when you need it, never the whole manual.
- **Always end with the board's clickable link,** on its own line, in every reply that delivers or reports work on a
  film, not only the first: `Storyboard: http://127.0.0.1:8840/#<board>`. Work without a board (a sketch, a test, a
  reel in a temp folder) gets one first, so there is always a link to give. (The user, 2026-10-05: "give clickable
  link to storyboard always".)
- **If the server won't start,** use `~/dev/storyboard/sb` (`sb help`). It works on the board files
  directly, except `wait`, `say` and `focus`. Tell the user the server is down.

## In Codex

Everything above holds. These points differ from Claude Code:

- **Find `sb` and the server.** Use `sb` on PATH or its absolute path in the Cutroom checkout (default
  `~/dev/storyboard/sb`). `sb manual` prints the overview and `sb manual <topic>` one topic. For live work, use
  the `/agent` URL from the hand-off (default `http://127.0.0.1:8840/agent`); `SB_PORT` and `SB_HOME` override the
  CLI defaults. If the sandbox blocks loopback, report the permission issue before making live board changes.
- **Name yourself.** Pass `--as codex` on `sb` commands, `as=codex` on agent reads and waits, and
  `"as": "codex"` in agent API writes, so note receipts, replies and versions say who made them.
- **Listen inside the turn.** Run `sb --as codex -b <slug> wait --since <rev> --timeout 30`, with the revision
  from the hand-off, the first board read or the last delivery. If the shell returns a terminal session ID,
  poll that terminal for the result before opening another wait. If the user asks you to keep listening, keep
  the turn open, and report finished work in a progress update before the next wait: a wait that returns
  after your final reply needs another user turn before you can act on it. After a quiet timeout or a
  disconnect, wait again from the same revision. A board bound with `sb wake bind <chat-uuid>` queues each Send
  to that chat instead: finish the turn after each batch, and don't run a wait on that board as well.
- **Look at the picture.** For a marked-up note, open the local image path it gives. For a sheet, strip or
  frame, ask for `format=path` (or use `sb sheet`, `sb strip`, `sb frame`) and open the file in the session's
  image viewer. If the session can't open it, ask the user to attach the image and work from the recorded
  coordinates until then.
