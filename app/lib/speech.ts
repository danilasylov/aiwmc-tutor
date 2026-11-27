import { AUDIO_VERSION, audioKey } from './word-key';

/**
 * Озвучивание. Два источника, в таком порядке:
 *
 *   1. **запись живого голоса** для отдельного слова — /api/audio/<слово>, см. word-audio.ts;
 *   2. **синтез в браузере** для всего остального (примеры из справочника — это предложения,
 *      их никто не записывал) и для слов, записи которых нет.
 *
 * Синтез остался, но перестал быть безымянным: раньше здесь создавался SpeechSynthesisUtterance
 * без голоса вообще, то есть говорил голос системы по умолчанию — на Windows это Microsoft
 * David, он и звучал «слабеньким движком». Выбор голоса по списку предпочтений ниже ничего не
 * стоит и заметно меняет результат там, где записи нет.
 */

/** Слова, для которых записи нет: чтобы не ходить за ними снова на каждый клик. */
const noRecording = new Set<string>();
/** Слова, которые уже просили заранее, — второй раз тянуть незачем. */
const prefetched = new Set<string>();

/**
 * Один переиспользуемый <audio> на всё приложение, а не новый на каждое слово, — и это не про
 * экономию объектов. Каждый play() в приложении вызывается синхронно из обработчика клика по
 * кнопке-динамику (см. WordRow в Trainer.tsx и её аналоги) — «на слух» до 2026-09-17 включал
 * звук сам при смене карточки, без нажатия, и браузер был вправе такой вызов отклонить
 * (NotAllowedError); теперь звук только по кнопке, и жест уже есть. Приём с распечаткой
 * элемента на первом касании страницы (unlock ниже) оставлен как защита: даже клик по кнопке
 * иногда не считается «настоящим» жестом на мобильном Safari, если между кликом и play()
 * успевает пройти чужой код, а первый касание страницы происходит раньше и надёжнее.
 */
let player: HTMLAudioElement | null = null;
let playing: HTMLAudioElement | null = null;

/** Тишина в 1/8000 секунды — ею и открывается право играть. */
const SILENCE = 'data:audio/wav;base64,UklGRiUAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQEAAACA';

function ensurePlayer(): HTMLAudioElement {
  if (!player) player = new Audio();
  return player;
}

function unlock(): void {
  const audio = ensurePlayer();
  audio.src = SILENCE;
  void audio
    .play()
    .then(() => {
      audio.pause();
      audio.currentTime = 0;
    })
    .catch(() => {
      // Не вышло — не страшно: следующий жест будет настоящим нажатием на «произнести».
    });
}

if (typeof window !== 'undefined') {
  // capture: true — жест засчитывается, даже если обработчик ниже по дереву остановит всплытие.
  window.addEventListener('pointerdown', unlock, { once: true, capture: true });
  window.addEventListener('keydown', unlock, { once: true, capture: true });
}

function audioUrl(key: string): string {
  // ?v= — только чтобы сменить ключ в кэше браузера при смене правил отбора; сервер его не
  // читает (см. AUDIO_VERSION), как и у словаря книги.
  return `/api/audio/${encodeURIComponent(key)}?v=${AUDIO_VERSION}`;
}

/**
 * Заранее тянет запись, пока человек читает перевод. К моменту нажатия кнопки ответ уже лежит
 * в кэше браузера, и звук идёт сразу — иначе первое произнесение нового слова ждёт, пока
 * сервер сходит на Викисклад.
 *
 * Тело ответа дочитываем и выбрасываем: незавершённую загрузку браузер вправе отменить, и
 * тогда в кэш ничего не ляжет.
 */
export function prefetchWordAudio(raw: string): void {
  if (typeof window === 'undefined') return;
  const key = audioKey(raw);
  if (!key || noRecording.has(key) || prefetched.has(key)) return;
  prefetched.add(key);
  void fetch(audioUrl(key))
    .then(async (response) => {
      if (response.status === 404) {
        noRecording.add(key);
        return;
      }
      await response.arrayBuffer().catch(() => undefined);
    })
    .catch(() => {
      // Сеть отвалилась — пусть следующая попытка будет честной.
      prefetched.delete(key);
    });
}

export function speak(text: string, lang: string = 'en-US'): void {
  if (typeof window === 'undefined') return;
  const key = audioKey(text);
  if (key && !noRecording.has(key)) {
    playRecording(key, text, lang);
    return;
  }
  speakSynth(text, lang);
}

function stopAll(): void {
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  if (playing) {
    playing.pause();
    playing = null;
  }
}

function playRecording(key: string, text: string, lang: string): void {
  stopAll();
  const audio = ensurePlayer();
  audio.src = audioUrl(key);
  playing = audio;
  // play() вызывается сразу, в обработчике нажатия: если сначала дождаться fetch, жест
  // пользователя будет уже «потрачен», и iOS откажется играть звук.
  void audio.play().catch((error: unknown) => {
    const name = error instanceof DOMException ? error.name : '';
    // NotAllowedError — запрет автовоспроизведения, слово тут ни при чём: пометить его как
    // «без записи» значило бы лишить его живого голоса навсегда из-за одного отказа.
    if (name !== 'NotAllowedError') noRecording.add(key);
    if (playing === audio) playing = null;
    speakSynth(text, lang);
  });
}

/**
 * Голоса синтеза — только женские: слово без записи должно звучать тем же полом, что и слово
 * с записью (записи отбираются женскими, см. word-audio.ts). Это список **имён**, и иначе
 * нельзя: SpeechSynthesisVoice не сообщает пол вообще — ни поля, ни признака, только имя,
 * язык и «локальный ли». Порядок: сетевые голоса Google (Chrome, Android) и системные Apple
 * звучат заметно живее остальных.
 *
 * Голоса Siri («Siri Voice 1…4») сюда не входят намеренно: по имени их пол не определить.
 */
const FEMALE_VOICES = [
  /google us english$/i,
  /google uk english female/i,
  /^samantha/i,
  /^ava/i,
  /^allison/i,
  /^susan/i,
  /^karen/i,
  /^moira/i,
  /^tessa/i,
  /^fiona/i,
  /microsoft (aria|jenny|michelle|ana|eva|zira|hazel|susan)/i,
];

/** Заведомо мужские имена: если женского голоса в системе нет, берём хотя бы не эти. */
const MALE_VOICES =
  /google uk english male|microsoft (david|mark|guy|eric|andrew|brian|christopher|roger|steffan)|^daniel|^alex$|^fred|^tom|^oliver|^rishi|^arthur/i;

let cachedVoice: SpeechSynthesisVoice | null = null;
let cachedFor = '';

function pickVoice(lang: string): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  const prefix = lang.slice(0, 2).toLowerCase();
  const sameLang = voices.filter((voice) => voice.lang.replace('_', '-').toLowerCase().startsWith(prefix));
  const pool = sameLang.length ? sameLang : voices;
  for (const pattern of FEMALE_VOICES) {
    const hit = pool.find((voice) => pattern.test(voice.name));
    if (hit) return hit;
  }
  // Женского в системе не нашлось (бывает: голый Linux, урезанная сборка Android). Тогда хотя
  // бы не мужской из тех, что известны по именам, — и только потом что угодно.
  const exact = pool.filter((voice) => voice.lang.replace('_', '-').toLowerCase() === lang.toLowerCase());
  const rest = exact.length ? exact : pool;
  return rest.find((voice) => !MALE_VOICES.test(voice.name)) ?? rest[0] ?? null;
}

function speakSynth(text: string, lang: string): void {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  // Список голосов в Chrome приезжает не сразу: первый getVoices() возвращает пустой массив,
  // и голос надо выбирать заново, пока он не найдётся, а не запоминать первый же null.
  if (cachedFor !== lang || !cachedVoice) {
    const voice = pickVoice(lang);
    if (voice) {
      cachedVoice = voice;
      cachedFor = lang;
    }
  }
  if (cachedVoice && cachedFor === lang) utterance.voice = cachedVoice;
  // Отдельное слово по умолчанию проговаривается скороговоркой — чуть медленнее разборчивее.
  if (audioKey(text)) utterance.rate = 0.9;
  window.speechSynthesis.speak(utterance);
}
