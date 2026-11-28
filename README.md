# gleb.day

The homepage is a static GitHub Pages site. The React source for the portfolio lives in `js/projects.jsx` and `js/project-wall.js`. The production bundle is checked in, so Pages can serve it directly.

## Add a project

Install the dependencies with `pnpm install --frozen-lockfile`. Keep FFmpeg and ffprobe available on your PATH. From the repository root, run:

```sh
pnpm run add-project "/path/to/final-video.mov" "Project name" "Editing · AI compositing"
```

The last argument is optional. The command prepares a browser-compatible MP4, a standalone cover, and a sheet of preview frames. It reads the duration and proportions from the encoded video, adds the new project to the catalog, retires one sample project when available, and builds the site. It accepts one title for both languages. For translations, edit the project's bilingual record in `assets/projects.json` and run `pnpm run build`.

Commit the updated catalog, the new directory under `assets/reels/`, and the regenerated `js/projects.js` bundle for GitHub Pages.

## Локальный редактор

Запуск на Mac через `pnpm run editor` либо `node _editor/server.mjs`. Редактор открывается в браузере по одноразовой ссылке на loopback и работает, пока запущен процесс. Видео можно выбрать в редакторе, остановить на нужном кадре и добавить комментарий с таймкодом, текстом и длительностью. Для существующей работы можно менять метаданные и комментарии. Новая работа заменяет одну демонстрационную карточку, пока в галерее есть демонстрационные материалы.

Сохранение записывает изменения в рабочую копию. Публикация отправляет каталог и медиа в `origin/main` обычным fast-forward push. Для неё нужен доступ владельца к этому репозиторию GitHub. Видео кодируется через FFmpeg, лимит итогового MP4 составляет 95 МиБ. GitHub Pages не публикует каталог `_editor/`.

В редакторе поле «Раздел» выбирает между постпродакшном и аэросъёмкой. Новое видео заменяет заглушку в выбранном разделе. Публичная ссылка на версию с аэросъёмкой — `https://gleb.day/?mode=drone#portfolio`.
