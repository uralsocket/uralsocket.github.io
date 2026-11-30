'use strict';
(() => {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const notes = [
    { name: 'МИРА', text: 'Ты справишься. Я в тебя верю.' },
    { name: 'МАКС', text: 'Люблю тебя. Даже в понедельник.' },
    { name: 'ЛЕРА', text: 'Ну что, кофе? Я у твоего дома.' },
    { name: 'САША', text: 'Пока тишина. Подай первый сигнал_' }
  ];
  const frames = new WeakMap();
  const symbols = '01#%*+=/:;<>[]';
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('ru', { granularity: 'grapheme' }) : null;
  const characters = value => segmenter ? [...segmenter.segment(value)].map(x => x.segment) : Array.from(value);
  const textOnly = value => characters(value).filter(char => !/[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3\ufe0f\u200d]/u.test(char)).join('').replace(/[\u0000-\u001f\u007f]/g, ' ');
  const constrain = value => characters(textOnly(value)).slice(0, 42).join('');

  function decode(element, text) {
    if (frames.has(element)) cancelAnimationFrame(frames.get(element));
    if (reduced.matches || document.hidden) { element.textContent = text; return; }
    const letters = characters(text), start = performance.now();
    const tick = now => {
      const progress = Math.min(1, (now - start) / 1000);
      element.textContent = letters.map((char, index) => index < Math.floor(letters.length * progress) || /\s/.test(char) ? char : symbols[Math.floor(Math.random() * symbols.length)]).join('');
      if (progress < 1) frames.set(element, requestAnimationFrame(tick));
      else frames.delete(element);
    };
    frames.set(element, requestAnimationFrame(tick));
  }

  function folderPath(width, height, position = 0, tabWidth = 124, tabHeight = 28, radius = 6, inset = 8) {
    const w = Math.max(1, Math.round(width)), h = Math.max(tabHeight + 8, Math.round(height));
    const tab = Math.min(tabWidth, w - inset * 2), left = Math.round(inset + (w - tab - inset * 2) * position), right = left + tab;
    let path = `M1 ${tabHeight + 1} H${left}`;
    for (let i = 1; i <= 7; i++) path += ` H${left + i * 2} V${Math.round(tabHeight * (1 - i / 7)) + 1}`;
    path += ` H${right - 14}`;
    for (let i = 1; i <= 7; i++) path += ` H${right - 14 + i * 2} V${Math.round(tabHeight * i / 7) + 1}`;
    path += ` H${w - 1} V${h - radius - 1}`;
    for (let i = 2; i <= radius; i += 2) path += ` H${w - i - 1} V${h - radius + i - 1}`;
    path += ` H${radius + 1}`;
    for (let i = 2; i <= radius; i += 2) path += ` V${h - i - 1} H${radius - i + 1}`;
    return path + ' Z';
  }
  const ns = 'http://www.w3.org/2000/svg';
  function drawPath(svg, d, fill) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d); path.setAttribute('fill', fill);
    path.setAttribute('stroke', '#27251e'); path.setAttribute('stroke-width', '2');
    path.setAttribute('stroke-linejoin', 'miter'); svg.append(path);
  }
  function drawWidget(widget, selected = 0) {
    widget.dataset.selected = String(selected);
    const svg = $('.folder-art', widget), { width, height } = widget.getBoundingClientRect();
    svg.setAttribute('viewBox', `0 0 ${Math.round(width)} ${Math.round(height)}`); svg.replaceChildren();
    for (let i = 0; i < 3; i++) if (i !== selected) drawPath(svg, folderPath(width, height, i / 2, width / 3, 32, 8, 0), '#b3aa99');
    drawPath(svg, folderPath(width, height, selected / 2, width / 3, 32, 8, 0), '#c8bead');
  }
  let heroSelected = 0;
  function chooseHero(index) {
    heroSelected = index; drawWidget($('#hero-widget'), index);
    $$('[data-hero]').forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
    decode($('#hero-message'), notes[index].text);
  }
  $$('[data-hero]').forEach(button => button.addEventListener('click', () => chooseHero(Number(button.dataset.hero))));
  $$('[data-note]').forEach(button => button.addEventListener('click', () => {
    const index = Number(button.dataset.note); selectFolder(index, true);
    const article = $$('.app-folder')[index], input = $('.composer', article);
    input.value = notes[index].text; updateInput(index, input, article);
    $('#how').scrollIntoView({ behavior: reduced.matches ? 'instant' : 'smooth', block: 'start' });
  }));
  $('#hero-reply').addEventListener('click', () => {
    selectFolder(heroSelected, true);
    $('#how').scrollIntoView({ behavior: reduced.matches ? 'instant' : 'smooth', block: 'start' });
    window.setTimeout(() => $(`#message-${heroSelected}`).focus({ preventScroll: true }), reduced.matches ? 0 : 400);
  });

  let selectedFolder = 0;
  const drafts = ['', '', '', ''];
  const cabinet = $('#cabinet');
  notes.forEach((note, index) => {
    const article = document.createElement('div');
    article.className = 'app-folder' + (index === 0 ? ' selected' : '');
    article.style.setProperty('--position', [0, 1, .5, 0][index]);
    article.innerHTML = `<svg class="folder-art" aria-hidden="true"></svg>
      <button class="folder-toggle" type="button" aria-expanded="${index === 0}" aria-controls="folder-detail-${index}" aria-label="Папка ${note.name}"><span class="folder-name">${note.name}</span><span class="folder-state"><span>00${index + 1}</span><span class="state-text">${index === 0 ? '[ ОТКРЫТО ]' : index === 3 ? '[ НЕТ ЗАПИСОК ]' : '[ ВХОДЯЩЕЕ ]'}</span></span></button>
      <div class="folder-details" id="folder-detail-${index}"${index !== 0 ? ' inert' : ''}><div class="folder-clip"><div class="folder-content">
        <div class="incoming-label"><span>ОТ: ${note.name}</span><span>${index === 3 ? '--:--' : '19:42'}</span></div><p class="incoming-message">${note.text}</p>
        <label class="composer-label" for="message-${index}"><span>ТВОЙ ОТВЕТ</span><span class="character-count">00 / 42</span></label>
        <textarea class="composer" id="message-${index}" aria-label="Записка для ${note.name}" rows="2" placeholder="Напиши пару слов_" spellcheck="false"></textarea><button class="send-button" type="button" disabled>ПЕРЕДАТЬ</button>
      </div></div></div>`;
    cabinet.append(article);
    $('.folder-toggle', article).addEventListener('click', () => selectFolder(index));
    const input = $('.composer', article);
    input.addEventListener('input', event => {
      if (event.isComposing) return;
      updateInput(index, input, article);
    });
    input.addEventListener('compositionend', () => updateInput(index, input, article));
    $('.send-button', article).addEventListener('click', () => sendDemo(index));
  });
  function updateInput(index, input, article) {
    const next = constrain(input.value);
    if (input.value !== next) input.value = next;
    drafts[index] = next;
    $('.character-count', article).textContent = `${String(characters(next).length).padStart(2, '0')} / 42`;
    $('.send-button', article).disabled = !next.trim();
  }
  function drawFolder(article, index) {
    const svg = $('.folder-art', article), { width, height } = article.getBoundingClientRect();
    svg.setAttribute('viewBox', `0 0 ${Math.round(width)} ${Math.round(height)}`); svg.replaceChildren();
    drawPath(svg, folderPath(width, height, [0, 1, .5, 0][index]), index === selectedFolder ? '#c8bead' : index % 2 ? '#b3aa99' : '#bdb4a3');
  }
  function selectFolder(index, force = false) {
    if (index === selectedFolder && !force) return;
    selectedFolder = index;
    $$('.app-folder').forEach((article, i) => {
      article.classList.toggle('selected', i === index);
      $('.folder-toggle', article).setAttribute('aria-expanded', String(i === index));
      $('.folder-details', article).inert = i !== index;
      $('.state-text', article).textContent = i === index ? '[ ОТКРЫТО ]' : i === 3 ? '[ НЕТ ЗАПИСОК ]' : '[ ВХОДЯЩЕЕ ]';
      drawFolder(article, i);
    });
    decode($('.incoming-message', $$('.app-folder')[index]), notes[index].text);
  }
  let sendTimer;
  function sendDemo(index) {
    const text = constrain(drafts[index]).trim();
    if (!text) return;
    clearTimeout(sendTimer);
    const line = $('#signal-line'); line.classList.remove('transmitting'); void line.offsetWidth; line.classList.add('transmitting');
    $('#transfer-status').textContent = 'ПЕРЕДАЁМ ЗАПИСКУ…';
    const article = $$('.app-folder')[index], input = $('.composer', article);
    input.value = ''; updateInput(index, input, article);
    sendTimer = setTimeout(() => {
      decode($('#recipient-message'), text);
      $('#recipient-time').textContent = 'RX ' + new Intl.DateTimeFormat('ru', { hour: '2-digit', minute: '2-digit' }).format(new Date());
      $('#transfer-status').textContent = 'ЗАПИСКА ДЛЯ ' + notes[index].name + ' ПЕРЕДАНА';
    }, reduced.matches ? 0 : 550);
  }

  const guideScreens = [
    '<p class="guide-kicker">НА ОБОИХ iPHONE</p><img class="guide-icon" src="assets/icon.svg" width="78" height="78" alt="Иконка PGR42"><p class="guide-label">PGR42</p><p class="guide-text">TestFlight → PGR42<br>Вход в iCloud в настройках iPhone</p>',
    '<p class="guide-kicker">+ КОНТАКТ / iCloud</p><p class="guide-text" style="text-align:left">Имя друга</p><div class="guide-field">МИРА<span class="cursor" aria-hidden="true">_</span></div><div class="guide-cta">ПРИГЛАСИТЬ ЧЕРЕЗ iCloud</div><p class="guide-text" style="margin-top:22px">Это имя папки на твоём телефоне</p>',
    '<p class="guide-kicker">СИСТЕМНОЕ ОКНО APPLE</p><p class="guide-label">PGR42</p><div class="share-line"><span class="share-person">ТЫ</span><span>Владелец папки</span></div><p class="add-participant">[ + ] Добавить участника</p><div class="guide-cta">ОТПРАВЬ ПРИГЛАШЕНИЕ ДРУГУ</div>',
    '<p class="guide-kicker">НА iPHONE ДРУГА</p><p class="guide-check" aria-hidden="true">[ + ]</p><p class="guide-label">Принять<br>приглашение</p><p class="guide-text">Открыть ссылку → принять → PGR42<br>Теперь можно писать в обе стороны</p>'
  ];
  let guideSelected = -1;
  function showStep(index) {
    if (guideSelected === index) return;
    guideSelected = index;
    $$('[data-step]').forEach((button, i) => { button.classList.toggle('active', i === index); button.setAttribute('aria-pressed', String(i === index)); });
    $$('.guide-progress span').forEach((item, i) => item.classList.toggle('active', i === index));
    const display = $('#guide-display'); display.classList.remove('changing'); display.innerHTML = guideScreens[index]; void display.offsetWidth; display.classList.add('changing');
  }
  $$('[data-step]').forEach(button => button.addEventListener('click', () => showStep(Number(button.dataset.step))));
  showStep(0);

  const resize = new ResizeObserver(entries => entries.forEach(({ target }) => {
    if (target.classList.contains('widget')) drawWidget(target, Number(target.dataset.selected || 0));
    else drawFolder(target, $$('.app-folder').indexOf(target));
  }));
  $$('.widget,.app-folder').forEach(element => resize.observe(element));
  document.fonts.ready.then(() => {
    $$('.widget').forEach(widget => drawWidget(widget, Number(widget.dataset.selected || 0)));
    $$('.app-folder').forEach(drawFolder);
    decode($('#hero-message'), notes[heroSelected].text);
  });
})();
