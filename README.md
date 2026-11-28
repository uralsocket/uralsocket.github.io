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

Запуск на Mac через `pnpm run editor` либо `node _editor/server.mjs`. Редактор открывается в браузере по одноразовой ссылке на loopback и работает, пока запущен процесс. В редакторе можно загрузить или заменить видео, поставить свою обложку или взять её из ролика, заполнить название и описание. Для комментария задаются начало и конец в секундах либо по текущему кадру. Позицию комментария поверх видео можно выбрать на кадре или задать в процентах. При удалении работы её папка перемещается в локальную корзину `_editor/.trash/`. Публикация удаляет файлы из текущей версии сайта, история Git сохраняет прежние коммиты. Новая работа заменяет одну демонстрационную карточку, пока в галерее есть демонстрационные материалы.

Сохранение записывает изменения в рабочую копию. Публикация отправляет тексты, изображения, каталог и медиа в `origin/main` обычным fast-forward push. Для неё нужен доступ владельца к этому репозиторию GitHub. Видео кодируется через FFmpeg, лимит итогового MP4 составляет 95 МиБ. GitHub Pages не публикует каталог `_editor/`.

В редакторе поле «Раздел» выбирает между постпродакшном и аэросъёмкой. Порядок задаётся номером места или нажатием на ячейку схемы. Мозаика на сайте адаптируется к размеру экрана. Новое видео заменяет заглушку в выбранном разделе. Публичная ссылка на версию с аэросъёмкой — `https://gleb.day/?mode=drone#portfolio`.

Во вкладке «Тексты и изображения» выберите страницу, язык и размер экрана, затем нажмите на нужный элемент макета. «Навигация» позволяет взаимодействовать с сайтом и раскрывать плашки. Фотографии первого экрана и составные обложки доступны в списке «Фон и обложки». Нажатие на карточку с видео открывает её форму во вкладке «Работы». Переводы сохраняются отдельно для доступных на странице языков.

«Сохранить черновик» записывает правки на Маке. «Опубликовать на сайте» отправляет сохранённые правки на GitHub Pages. Для замены изображений нужны FFmpeg и WebP (команда `cwebp`, на Mac доступна через `brew install webp`). Загруженные изображения преобразуются в WebP с длинной стороной до 2560 пикселей. Макет кабинета работает на локальном адресе с сессией, выданной при запуске.

В разделе «Раскладка галереи» можно выбрать постпродакшн или аэросъёмку, количество видимых работ от 4 до 20 или режим «Все загруженные», а также форму карточек. Кабинет запоминает вариант для каждого сохранённого количества и каждого раздела. Порядок берётся из списка работ: если выбрано меньше работ, на сайте показываются первые по порядку. Свободные места видны только на схеме кабинета. Чтобы отправить настройки на сайт, сохрани раскладку и нажми «Опубликовать на сайте».
