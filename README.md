# Pomodoro Flow

A Pomodoro timer with built-in YouTube integration. Stay focused with timed work sessions while your music or study playlist plays automatically.

![Work · Short Break · Long Break modes with a YouTube player panel](.github/screenshot.png)

## Features

- **Pomodoro timer** — 25 min work / 5 min short break / 15 min long break (all customizable)
- **YouTube integration** — paste any video URL, playlist URL, or bare ID to load it in-app
- **Auto-control** — YouTube plays when work starts, pauses on breaks
- **Video queue** — line up individual videos; they play in order and advance automatically
- **Recently played** — one-click replay of your last 3 videos
- **Desktop notifications + audio beep** when each phase ends
- **Auto-start** option to move between phases without clicking
- **Keyboard shortcuts** for hands-free control
- **Settings persist** across page reloads via localStorage
- **Zero build step** — plain HTML/CSS/JS, runs anywhere

## How to use

### Run locally (no install)

Open `app/index.html` directly in your browser. That's it.

### Run with Docker

```bash
docker compose up --build
```

Then open [http://localhost:8080](http://localhost:8080).

---

## Timer

| Button | Action |
|--------|--------|
| **Start** | Start the countdown |
| **Pause** | Pause mid-session (button becomes Resume) |
| **Reset** | Reset current phase back to full duration |
| Work / Short Break / Long Break | Switch phases manually at any time |

The ring around the timer drains as time runs out. The four dots below track where you are in your 4-session cycle — every 4 work sessions triggers a long break.

## YouTube panel

1. Paste a YouTube URL into the input field at the top of the YouTube panel.
2. Hit **Load** (or press Enter).

Supported URL formats:

| Format | Example |
|--------|---------|
| Video URL | `https://youtube.com/watch?v=dQw4w9WgXcQ` |
| Playlist URL | `https://youtube.com/playlist?list=PLxxxxxx` |
| Video + playlist | `watch?v=…&list=…` (plays the full playlist) |
| Bare video ID | `dQw4w9WgXcQ` |
| Bare playlist ID | `PLxxxxxx` |

Use **Prev** and **Next** to skip tracks within a playlist or queue.

### Auto-control

When the **Auto-control** toggle is on (default), the player automatically:

- **Plays** when a work session starts
- **Pauses** when a break starts

Turn it off to manage playback independently.

## Video queue

Add individual videos below the player to build a custom queue. Videos play in order and auto-advance when one ends.

- **▶** — play immediately
- **↑ / ↓** — reorder
- **×** — remove
- Add via URL input or press **Enter**

## Settings

Click **⚙ Settings** (bottom of the page) to adjust:

| Setting | Default |
|---------|---------|
| Work duration | 25 min |
| Short break | 5 min |
| Long break | 15 min |
| Auto-start next phase | Off |

## Keyboard shortcuts

| Key | Action |
|-----|--------|
| `Space` | Start / Pause timer |
| `R` | Reset timer |
| `N` | Next video |
| `P` | Previous video |

Shortcuts are disabled when focus is inside a text input.

## Notifications

On first click the app requests browser notification permission. When a phase ends you get a desktop notification and a short audio beep.

## Project structure

```
app/
  index.html   — markup
  style.css    — styles
  app.js       — all application logic
Dockerfile     — nginx:alpine image
docker-compose.yml
nginx.conf     — SPA routing, gzip, security headers, cache rules
```
