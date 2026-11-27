# gleb.day

The homepage is a static GitHub Pages site. The React source for the portfolio lives in `js/projects.jsx` and `js/project-wall.js`. The production bundle is checked in, so Pages can serve it directly.

## Add a project

Install the dependencies with `pnpm install --frozen-lockfile`. Keep FFmpeg and ffprobe available on your PATH. From the repository root, run:

```sh
pnpm run add-project "/path/to/final-video.mov" "Project name" "Editing · AI compositing"
```

The last argument is optional. The command prepares a browser-compatible MP4, a standalone cover, and a sheet of preview frames. It reads the duration and proportions from the encoded video, adds the new project to the catalog, retires one sample project when available, and builds the site. It accepts one title for both languages. For translations, edit the project's bilingual record in `assets/projects.json` and run `pnpm run build`.

Commit the updated catalog, the new directory under `assets/reels/`, and the regenerated `js/projects.js` bundle for GitHub Pages.
