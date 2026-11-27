import { callAiEngine } from './ai-engine';
import { firstJsonValue } from './ai-json';
import { checkAiSpend } from './ai-guard';
import { recordAiUsage } from './ai-usage';
import { all, one, run } from './db';
import { censorTranslations, isObscene } from './profanity.mjs';
import { cleanPos, cleanUsual } from './usual-translation';
import type { AiRefusal } from './ai-guard';
import type { User } from './auth';
import type { Row } from './db';

/**
 * Мнемоническая подсказка к слову — для режима «Мнемоника» (2026-09-16, до 2026-09-18 —
 * «трудные слова»).
 *
 * Зачем она именно там: режим собирает слова, которые человек сам отметил звёздочкой (до
 * 2026-09-18 — забытые три раза и больше, отбор был автоматическим), и только собирает.
 * Повторять залипшее слово чаще — единственное, что точно не работает (см. training.ts),
 * так что смысл режима в том, чтобы человек разобрался с такими словами ДРУГИМ способом.
 * Мнемоника и есть этот способ. Границей расхода на ИИ раньше заодно служила редкость трёх
 * забываний; с ручным отбором эту роль играют только общая дневная квота и rate-limit —
 * см. app/lib/ai-guard.ts, порядок проверок в generateMnemonic ниже не изменился.
 *
 * Решения, которые из кода не видны:
 *   — подсказка составляется по требованию, по одному слову, а не пачкой, как предложения для
 *     пропуска. Пачка там оправдана тем, что очередь всё равно будет пройдена целиком; здесь
 *     же человек жмёт кнопку на том слове, на котором застрял, и составлять заранее десять
 *     подсказок, из которых девять не понадобятся, значило бы платить за девять;
 *   — и ровно поэтому она хранится навсегда (миграция 022). Подсказка не устаревает: слово
 *     звучит так же и значит то же. Второй заход на то же слово — из базы и бесплатно;
 *   — метод ключевого слова (созвучие + образ), а не «объясни происхождение»: этимология
 *     помогает тому, кто её и так любит, а созвучие работает у всех и проверяемо — либо
 *     похоже звучит, либо нет;
 *   — наружу уходит то же самое, что и для предложений-упражнений: слово, его переводы и
 *     часть речи из словаря, фраза из книги. Ни идентификатора, ни чего-либо о человеке.
 *     Перегенерация владельцем (ниже) добавляет к этому отвергнутые созвучия — слова, которые та
 *     же модель сама и придумала.
 *
 * 2026-09-22 (просьба владельца, поводом был purpose: «Пёс нарочно бежит к миске — его цель —
 * еда», где созвучия нет вовсе) — три добавления:
 *   — «честно нет созвучия» стало законным ответом: модель не выдумывает, а говорит, что
 *     явных ассоциаций у слова нет (mnemonic_none). Натянутая подсказка хуже никакой — её
 *     запоминают вместо слова;
 *   — кнопка обновления: та же модель составляет другую подсказку, не повторяя отвергнутое
 *     созвучие, или честно говорит, что другого нет. С того же дня она только у владельца
 *     (regenerateDraft), см. ниже;
 *   — заодно модель смотрит, не стоит ли первым в словаре редкий или чужой смысл (поле usual
 *     в ответе). С 2026-09-23 это предложение человеку больше не показывается и не хранится —
 *     переводы обновляются все разом кнопкой в «Моих словах» (translations-refresh.ts). Шаг
 *     в промпте оставлен намеренно: промпт настроен замером, и usual там — часть цепочки,
 *     из которой модель выводит meaning; выкинуть его значило бы перемерять качество заново.
 *
 * 2026-09-22, вторая просьба владельца — словарь мнемоники:
 *   — подсказка одна на слово для всех (word_mnemonics, миграция 028), а не своя у каждого.
 *     Владелец видит их все на /mnemonics и правит; правка доходит до каждого, у кого слово в
 *     списке. Второй человек с тем же словом получает готовую подсказку бесплатно;
 *   — перегенерация только у владельца и ложится черновиком: пока он не принял новую, все видят
 *     старую — новая генерация бывает и хуже;
 *   — у читателей лайк и дизлайк (voteMnemonic), владелец видит их счёт по каждому слову —
 *     по нему и решает, что перегенерировать;
 *   — в промпте созвучию разрешено совпадать только с началом слова или ударным слогом, как и
 *     принято в методе ключевого слова. Замер на 30 словах × 2 прогона: «ассоциаций нет» было
 *     22 из 60, стало 3 из 68 (с четырьмя международными словами в наборе). Требование
 *     совпадения со всем словом и было главной причиной пустых ответов, а не температура.
 */

// Поле model сохранено для совместимости протокола; серверный клиент использует Dahl DeepSeek Flash.
const MODEL = 'deepseek/deepseek-v4-flash';
// Семь коротких полей и две фразы — несколько сотен токенов; остальное запас, чтобы ответ не
// обрезался.
const MAX_TOKENS = 700;
// Температуры подобраны замером (2026-09-22, CLAUDE.md → «Ways to review»): 0.3 для первой
// подсказки — на 0.7 модель заметно чаще вставляла мусорные токены внутрь JSON; 0.7 для
// перегенерации владельцем — на 0.3 модель, получив отвергнутое созвучие, возвращала его же, а
// на 0.8 чаще отвечала «нет», чем находила другое. Частые «нет» лечились не температурой, а
// правилами промпта (см. выше).
const TEMPERATURE = 0.3;
const REFRESH_TEMPERATURE = 0.7;
// Если модель всё-таки повторила отвергнутое созвучие, — ещё одна попытка погорячее.
const RETRY_TEMPERATURE = 0.9;
const MAX_MNEMONIC_CHARS = 240;

/*
 * Промпт — победитель из шести вариантов на шестнадцати словах (2026-09-22, первый раунд), с
 * одним добавлением после (второй раунд, тот же день). Что в нём держит качество, и почему его
 * нельзя «упростить»:
 *   — поля ответа идут в том порядке, в каком модели надо думать (перевод → значение →
 *     звучание русскими буквами → кандидаты с оценкой → созвучие → что нарисовано →
 *     подсказка). Без рассуждений это и есть её рассуждение: созвучие, подобранное к
 *     записанному звучанию, выходит заметно честнее подобранного «на глаз»;
 *   — запрет транслита. Главный источник бреда до этого: модель брала «созвучием» само
 *     английское слово русскими буквами («Уонт», «Фраун», «Мэдоу») и ставила ему высший балл;
 *   — «каждая часть сочетания — настоящее слово» — против «Мед ов», «Эд мит»;
 *   — кандидаты строками «пёр пёс — 3», а не объектами с числом: модель время от времени
 *     вставляет мусорный токен прямо в число («score": inertia1), и объект ломал весь JSON.
 *     Внутри строки тот же мусор безвреден;
 *   — picture перед mnemonic и явное разрешение на null: модель, записав словами, что
 *     нарисовано, чаще сама видит, что рисовать нечего.
 *
 * Второе добавление (повод — владелец заметил, что «be» вышло в «нет», хотя звучит похоже на
 * свой же перевод «быть», как и «moment»/«момент»): перевод теперь тоже законный кандидат в
 * созвучие, не только придуманное слово. Без этого добавления «международные» слова —
 * moment, doctor, taxi, restaurant, chocolate, coffee, planet, garage, hotel, sport, climate,
 * telephone — либо получали выдуманную сцену там, где сам перевод уже был готовым созвучием,
 * либо честно, но зря отвечали «нет». Три правила внутри добавления, каждое — ответ на
 * конкретную ошибку с первой попытки:
 *   — «проверяй так же строго, и только по звучанию» — без этой оговорки модель путала общее
 *     происхождение слова со звучанием и предлагала apelsin для orange (score 3: смысл
 *     совпадает, звук — нет). Явный контрпример в тексте промпта исправил это на всех прогонах;
 *   — «возьми его точно той же строкой, что в dictionary» — без неё модель пересобирала перевод
 *     по слуху и один раз превратила «шоколад» в несуществующее «чоколад». После явного запрета
 *     переспрашивать по слуху не повторилось ни разу за дальнейшие прогоны;
 *   — «be» намеренно НЕ вошло в тот же ряд, что moment: «быть» проигрывает выдуманному «бить»
 *     собственной оценке модели (звук «ы» дальше от «biː», чем «и»), и на разных прогонах слово
 *     выходит то «нет», то с придуманным «бить» — то есть модель не обманывает себя, что «be» —
 *     международное слово, только потому что оно означает то же самое, что и «быть».
 * «water» осталась нестабильной («вода», «уточка», «вот эр» на разных прогонах) — это было и на
 * промпте до добавления, не его следствие, и не единственное такое слово (ср. «meadow»,
 * «although», «fair» из первого раунда) — терпимый шум, для которого и существует обновление.
 *
 * Третье добавление (тот же день, повод — владелец захотел посмотреть «Актуализировать перевод»
 * на puzzling, у которого в словаре пусто, и предложения не было вовсе). До этого пункт 1 просил
 * заполнить usual, только если В dictionary есть что улучшить («первым стоит редкое» и т. п.) —
 * буквально пустой массив это условие не описывал явно, и на пустом словаре модель предлагала
 * usual где-то в трети прогонов из пяти, а не всегда. Явный отдельный случай «dictionary пуст
 * вовсе — переводи по word/base и context» поднял это до 5 из 5 на puzzling и 4 из 4 на eerie/
 * bewildering (слова без видимого сходства с русским словом-подсказкой, то есть это не эффект от
 * второго добавления). На словах с непустым и годным словарём (admit, frown, purpose, stubborn,
 * seize) ничего не изменилось — usual остался null, как и был.
 *
 * Четвёртое изменение (тот же день, повод — владелец: «слишком у многих слов пишется, что
 * ассоциаций нет»). Главная причина была в требовании, чтобы созвучие звучало как слово целиком:
 * у большинства слов такого русского слова нет. В методе ключевого слова достаточно начала слова
 * или ударного слога (anxious — «Анка», whether — «Ветер»), и score 2 теперь значит именно это;
 * кандидатов шесть, а не четыре, разрешены имена, персонажи, марки; null — только для артиклей и
 * совсем служебных слов. Пример whether — null заменён на whether — «Ветер» и the — null. Замер:
 * «нет» 22 из 60 → 3 из 68. «Интернациональное слово» заодно ограничено дословным переводом из
 * dictionary — промпт это держит не всегда, поэтому то же проверяет код (fakeInternational).
 *
 * Строки промпта совпадают с проверенным текстом байт в байт — правка любой из них
 * отменяет все замеры.
 */
const SYSTEM_PROMPT = [
  'Ты придумываешь мнемонические подсказки для русскоязычного человека, который учит английские слова по художественным книгам. На входе JSON одного слова: word — слово ровно в той форме, в какой оно встретилось; base — начальная форма, если отличается; pos — часть речи по словарю; dictionary — переводы из словаря; context — предложение из книги, где слово встретилось (может отсутствовать); avoid — созвучия, которые человек уже видел и отверг (может отсутствовать): их в candidates не бери, найди другие или честно ответь null.',
  '',
  'Порядок работы — он же порядок полей ответа:',
  '1. usual и usualPos. Проверка перевода. Если в dictionary нет самого употребительного значения слова, первым стоит редкое, устаревшее или ошибочное, ИЛИ dictionary пуст вовсе (словарь слова не знает), в usual перечисли 1–4 перевода так, как их дал бы хороший учебный словарь, от самого частого — при пустом dictionary выведи их из word/base и context, не оставляй usual пустым только потому, что сравнивать не с чем, — а в usualPos — часть речи этого значения, одно из: сущ., гл., прил., нареч., мест., предл., союз, межд., числ., опред., част. Синонимы и другой порядок близких значений — не повод: если словарь непустой и в порядке, usual и usualPos равны null.',
  '2. meaning — одно основное значение слова по-русски: usual[0], если ты заполнил usual, иначе самое частое из dictionary.',
  '3. say — как слово звучит по-английски, русскими буквами, ударный слог заглавными: пЁр-пэс, Ив-н, уОнт.',
  '4. candidates — 6 разных кандидатов в созвучие. Сначала проверь сам перевод: если одна из строк dictionary вслух звучит почти как say целиком, отличаясь не больше чем одним звуком (moment — «момент», doctor — «доктор»), это законный кандидат с пометкой «перевод»; слово, которого в dictionary нет, так помечать нельзя, а «вода» для water (уОтэ) и «честный» для fair не проходят — звук другой; общее происхождение или смысл в счёт не идут (apelsin для orange не подходит — совпадает смысл, а не звук), и бери его ТОЧНО той же строкой, что в dictionary, не пересобирай по слуху. Дальше — обычные кандидаты. Созвучию НЕ обязательно совпадать со всем словом: в методе ключевого слова достаточно, чтобы оно звучало как НАЧАЛО слова или его УДАРНЫЙ слог (anxious, Энкшэс — «Анка»; purpose, пЁр-пэс — «пёс»). Ищи широко: обычные слова, имена (Витя, Анка), известные персонажи, города, марки, сочетания двух-трёх слов по одному на слог. Кандидат — только НАСТОЯЩЕЕ русское слово или имя, и каждая часть сочетания — тоже настоящее слово: «мед ов», «и вэн», «эд мит» не годятся — «ов», «вэн», «мит» не слова. Транслит самого английского слова («уонт», «фраун», «мэдоу», «адмит», «вери») — не созвучие, у него score 0: он не даёт картинки. Каждый кандидат — строка вида «пёр пёс — 3», где число — оценка от 0 до 3: 3 — вслух звучит почти как say целиком; 2 — совпадает начало слова или ударный слог вместе с соседними согласными («пёс» для пЁр-пэс, «Анка» для Энкшэс, «ветер» для уЭзэ); 1 — похож только один звук; 0 — не похоже или транслит.',
  '5. sound — кандидат с наибольшим score, если score не меньше 2. Созвучие на 2 почти всегда находится — у девяти слов из десяти есть настоящее русское слово, похожее на ударный слог, — так что, если все кандидаты вышли ниже 2, придумай ещё три, целясь в ударный слог, и только если и они ниже 2 — null.',
  '6. picture — одной фразой, что нарисовано на картинке: кто или что из sound и что оно делает со значением. Если sound — это сам перевод, дословно одна из строк dictionary (слово оказалось международным), картинка не нужна: picture — «международное слово, звучит почти одинаково». Если связь сцены со значением держится только на пояснении — сначала попробуй другую сцену с тем же sound; null — только если и её нет.',
  '7. mnemonic — одно-два предложения, не длиннее 200 символов. Если sound — придуманный кандидат: начни с sound в кавычках-ёлочках, дальше одна конкретная сцена, где то, что названо в sound, прямо действует на meaning или наоборот (пила под подушкой, рябь в глазах от кроликов) — так, чтобы сцену можно было нарисовать и понять без пояснений. Нельзя: абсурд (рыцарь рубит врагов сортом яблок), пояснять созвучие словами («X — это как Y», «X значит …»), ставить созвучие и значение рядом без связи, пересказывать значение. Если sound — это перевод (международное слово): без сцены, одна фраза о самом сходстве, например «„Момент“ — интернациональное слово, звучит по-русски и по-английски почти одинаково». Если sound равно null, mnemonic тоже null — не выдумывай.',
  'Хорошо:',
  'rabbit (рЭбит) — «Рябит»: в глазах рябит от кроликов, их на поляне сотни.',
  'pillow (пИлоу) — «Пилу»: пилу спрятали под подушку — так себе подушка.',
  'lazy (лЭйзи) — «Лезет»: ленивый кот лезет на диван, лишь бы не ловить мышей.',
  'sheep (шип) — «Шип»: овца укололась о шип розы и жалобно заблеяла.',
  'sad (сэд) — «Сад»: в облетевшем осеннем саду грустно и пусто.',
  'moment (мОумент) — «момент» (международное слово): звучит по-русски и по-английски почти одинаково.',
  'whether (уЭзэ) — «Ветер»: поплывём ли мы сегодня — решит ветер, капитан смотрит на флюгер.',
  'anxious (Энкшэс) — «Анка»: пулемётчица Анка тревожно вглядывается в степь — не едут ли враги.',
  'the (зэ) — null: у артикля честной картинки нет, и это нормальный ответ.',
  'Плохо: созвучие, которое приходится пояснять («фер — это как фея»); сцена, где созвучие ни при чём; пересказ значения вместо картинки. null — редкость: только для артиклей и совсем служебных слов, у которых и ударный слог ничего не напоминает; у предлогов, союзов и наречий созвучие к ударному слогу обычно есть (whether — «ветер», without — «Витя»).',
  'По-русски, без этимологии, без грубого. Ответь только JSON вида {"usual":null,"usualPos":null,"meaning":"…","say":"…","candidates":["… — 0"],"sound":"…","picture":"…","mnemonic":"…"} — без пояснений и без markdown.',
].join('\n');

/** Что знает о подсказке к слову клиент. Совпадает с тем, что отдаёт toSavedWord в progress.ts. */
export interface MnemonicState {
  word: string;
  mnemonic: string | null;
  /** Модель решила, что честного созвучия нет, и подсказку не выдумала. */
  none: boolean;
  /** Голос этого человека за текущую версию подсказки. */
  vote: 1 | -1 | null;
}

export type MnemonicResult = ({ ok: true } & MnemonicState) | ({ ok: false } & AiRefusal);

const COLUMNS = `word, display, base, pos, translations, sentence`;

function findRow(userId: string, word: string): Row | null {
  return one(`SELECT ${COLUMNS} FROM saved_words WHERE user_id = ? AND word = ?`, userId, word);
}

/** Общая подсказка к слову (миграция 028) — одна на всех, у кого слово в списке. */
function sharedRow(word: string): Row | null {
  return one('SELECT * FROM word_mnemonics WHERE word = ?', word);
}

function checkWord(user: User, key: string): { word: string; row: Row } | ({ ok: false } & AiRefusal) {
  const word = key.trim();
  if (!word || word.length > 100) return { ok: false, status: 400, error: 'Нет слова' };
  const row = findRow(user.id, word);
  if (!row) return { ok: false, status: 404, error: 'Слова нет в вашем списке' };
  return { word, row };
}

/**
 * Подсказка для одного сохранённого слова. key — нормализованный ключ, как в saved_words.word.
 * С 2026-09-22 подсказка общая на слово: если её уже составили — для кого угодно, — она
 * отдаётся из базы, без обращения к модели и без расхода квоты.
 */
export async function generateMnemonic(user: User, key: string): Promise<MnemonicResult> {
  const found = checkWord(user, key);
  if ('ok' in found) return found;
  const { word, row } = found;
  if (sharedRow(word)) return { ok: true, ...stateOf(user.id, word) };

  const refusal = checkAiSpend(
    user,
    'Дневной лимит ИИ исчерпан — подсказку сейчас не составить'
  );
  if (refusal) return { ok: false, ...refusal };

  const input = modelInput(row);
  const answer = await askChecked(user, input, [], TEMPERATURE);
  if ('error' in answer) return { ok: false, status: 502, error: answer.error };

  const now = new Date().toISOString();
  // DO NOTHING: пока модель отвечала, то же слово мог составить кто-то другой — первая
  // записанная подсказка остаётся, чтобы у двух людей не оказалось двух разных.
  run(
    `INSERT INTO word_mnemonics (word, mnemonic, none, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(word) DO NOTHING`,
    word,
    answer.mnemonic,
    answer.mnemonic == null ? 1 : 0,
    now,
    now
  );
  return { ok: true, ...stateOf(user.id, word) };
}

/**
 * Лайк (1), дизлайк (-1) или снятие голоса (0). Голос относится к текущей версии подсказки:
 * владелец её заменил — прежний голос к новой не относится и в счёт не идёт. Голосовать можно
 * только за подсказку к слову из своего списка, и только за настоящую, а не за «ассоциаций нет».
 */
export function voteMnemonic(user: User, key: string, vote: number): MnemonicResult {
  const word = key.trim();
  const row = word ? findRow(user.id, word) : null;
  if (!row) return { ok: false, status: 404, error: 'Слова нет в вашем списке' };
  const shared = sharedRow(word);
  if (!shared || shared.mnemonic == null) return { ok: false, status: 409, error: 'Подсказки к этому слову нет' };
  if (vote === 0) {
    run('DELETE FROM mnemonic_votes WHERE user_id = ? AND word = ?', user.id, word);
  } else if (vote === 1 || vote === -1) {
    run(
      `INSERT INTO mnemonic_votes (user_id, word, version, vote, voted_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, word) DO UPDATE SET version = excluded.version, vote = excluded.vote,
         voted_at = excluded.voted_at`,
      user.id,
      word,
      Number(shared.version),
      vote,
      new Date().toISOString()
    );
  } else {
    return { ok: false, status: 400, error: 'Голос — 1, -1 или 0' };
  }
  return { ok: true, ...stateOf(user.id, word) };
}

// --- словарь мнемоники владельца (2026-09-22) -------------------------------------------------

/** Строка словаря мнемоники: подсказка, черновик, если он ждёт решения, и голоса за неё. */
export interface MnemonicEntry {
  word: string;
  display: string;
  mnemonic: string | null;
  none: boolean;
  version: number;
  /** Черновик перегенерации — ждёт решения владельца. null — черновика нет. */
  draft: { mnemonic: string | null; none: boolean; at: string } | null;
  likes: number;
  dislikes: number;
  /** У скольких людей слово в списке — сколько человек эту подсказку видят. */
  users: number;
  updatedAt: string;
}

export function listMnemonics(): MnemonicEntry[] {
  // Голоса — только за текущую версию: за прежнюю подсказку они ничего не говорят о нынешней.
  return all(
    `SELECT m.*,
       (SELECT COUNT(*) FROM mnemonic_votes v WHERE v.word = m.word AND v.version = m.version AND v.vote = 1) AS likes,
       (SELECT COUNT(*) FROM mnemonic_votes v WHERE v.word = m.word AND v.version = m.version AND v.vote = -1) AS dislikes,
       (SELECT COUNT(*) FROM saved_words s WHERE s.word = m.word) AS users,
       (SELECT MIN(s.display) FROM saved_words s WHERE s.word = m.word) AS display
     FROM word_mnemonics m`
  ).map(toEntry);
}

function toEntry(row: Row): MnemonicEntry {
  return {
    word: String(row.word),
    display: String(row.display ?? row.word),
    mnemonic: row.mnemonic == null ? null : String(row.mnemonic),
    none: !!Number(row.none),
    version: Number(row.version),
    draft:
      row.draft_at == null
        ? null
        : { mnemonic: row.draft == null ? null : String(row.draft), none: !!Number(row.draft_none), at: String(row.draft_at) },
    likes: Number(row.likes ?? 0),
    dislikes: Number(row.dislikes ?? 0),
    users: Number(row.users ?? 0),
    updatedAt: String(row.updated_at),
  };
}

function entryOf(word: string): MnemonicEntry | null {
  return listMnemonics().find((e) => e.word === word) ?? null;
}

export type AdminMnemonicResult = { ok: true; entry: MnemonicEntry } | ({ ok: false } & AiRefusal);

/**
 * Перегенерация по кнопке владельца. Новая подсказка ложится ЧЕРНОВИКОМ рядом с прежней, и все
 * по-прежнему видят прежнюю, пока владелец не решит: принять новую (acceptDraft) или оставить
 * старую (rejectDraft) — новая генерация бывает и хуже.
 *
 * Модели уходят созвучия, которые уже отвергнуты: текущее и прежний черновик, — иначе при
 * температуре повыше она всё равно нередко возвращала то же. Вход — слово из чьего-нибудь
 * списка (свой у владельца, если слово есть у него самого): переводы и фраза из книги нужны
 * модели, чтобы понять смысл.
 */
export async function regenerateDraft(admin: User, key: string): Promise<AdminMnemonicResult> {
  const word = key.trim();
  const shared = word ? sharedRow(word) : null;
  if (!shared) return { ok: false, status: 404, error: 'Подсказки к этому слову ещё нет' };

  const refusal = checkAiSpend(admin, 'Обращения к ИИ на этот час закончились');
  if (refusal) return { ok: false, ...refusal };

  const source =
    findRow(admin.id, word) ??
    one(`SELECT ${COLUMNS} FROM saved_words WHERE word = ? ORDER BY added_at DESC LIMIT 1`, word);
  const input = source ? modelInput(source) : { word, dictionary: [] as string[] };

  const avoid = [shared.mnemonic, shared.draft]
    .map((m) => soundOf(m == null ? null : String(m)))
    .filter((m): m is string => !!m);
  const avoidKeys = avoid.map(soundKey);
  let answer = await askChecked(admin, input, avoid, REFRESH_TEMPERATURE);
  if (!('error' in answer) && repeats(answer.mnemonic, avoidKeys)) {
    answer = await askChecked(admin, input, avoid, RETRY_TEMPERATURE);
    if (!('error' in answer) && repeats(answer.mnemonic, avoidKeys)) answer = { ...answer, mnemonic: null };
  }
  if ('error' in answer) return { ok: false, status: 502, error: answer.error };

  run(
    'UPDATE word_mnemonics SET draft = ?, draft_none = ?, draft_at = ? WHERE word = ?',
    answer.mnemonic,
    answer.mnemonic == null ? 1 : 0,
    new Date().toISOString(),
    word
  );
  return { ok: true, entry: entryOf(word)! };
}

/** Принять черновик: он становится подсказкой у всех, версия растёт, голоса начинаются заново. */
export function acceptDraft(key: string): AdminMnemonicResult {
  const word = key.trim();
  const shared = word ? sharedRow(word) : null;
  if (!shared) return { ok: false, status: 404, error: 'Подсказки к этому слову нет' };
  if (shared.draft_at == null) return { ok: false, status: 409, error: 'Черновика нет' };
  run(
    `UPDATE word_mnemonics SET mnemonic = draft, none = COALESCE(draft_none, 0), version = version + 1,
       draft = NULL, draft_none = NULL, draft_at = NULL, updated_at = ? WHERE word = ?`,
    new Date().toISOString(),
    word
  );
  return { ok: true, entry: entryOf(word)! };
}

/** Оставить старую: черновик выбрасывается, у всех ничего не меняется. */
export function rejectDraft(key: string): AdminMnemonicResult {
  const word = key.trim();
  if (!word || !sharedRow(word)) return { ok: false, status: 404, error: 'Подсказки к этому слову нет' };
  run('UPDATE word_mnemonics SET draft = NULL, draft_none = NULL, draft_at = NULL WHERE word = ?', word);
  return { ok: true, entry: entryOf(word)! };
}

/**
 * Подсказка, написанная владельцем от руки. Пустой текст — «ассоциаций нет». Как и принятие
 * черновика, это новая версия: голоса за прежний текст к этому не относятся.
 */
export function editMnemonic(key: string, text: string): AdminMnemonicResult {
  const word = key.trim();
  if (!word || !sharedRow(word)) return { ok: false, status: 404, error: 'Подсказки к этому слову нет' };
  const mnemonic = text.replace(/\s+/g, ' ').trim();
  if (mnemonic.length > MAX_MNEMONIC_CHARS) {
    return { ok: false, status: 400, error: `Не длиннее ${MAX_MNEMONIC_CHARS} символов` };
  }
  run(
    `UPDATE word_mnemonics SET mnemonic = ?, none = ?, version = version + 1,
       draft = NULL, draft_none = NULL, draft_at = NULL, updated_at = ? WHERE word = ?`,
    mnemonic || null,
    mnemonic ? 0 : 1,
    new Date().toISOString(),
    word
  );
  return { ok: true, entry: entryOf(word)! };
}

type Answer = { mnemonic: string | null; usual: string[]; usualPos: string | null };
type ModelInput = ReturnType<typeof modelInput>;

/**
 * ask плюс проверка, которую модели нельзя доверить: «интернациональное слово». На замере
 * (2026-09-22) модель объявляла международными ought — «от», housemaid — «Хаус мэйд», orange —
 * «Оранж», хотя ни одного из них нет среди переводов. Такая подсказка — прямая неправда, поэтому
 * она проверяется по словарю: созвучие обязано быть дословно одним из переводов. Не прошла —
 * ещё одна попытка погорячее, с этим созвучием в avoid; не прошла и она — «ассоциаций нет».
 */
async function askChecked(
  user: User,
  input: ModelInput,
  avoid: string[],
  temperature: number
): Promise<Answer | { error: string }> {
  const answer = await ask(user, input, avoid, temperature);
  if ('error' in answer || !fakeInternational(answer.mnemonic, input.dictionary)) return answer;
  const sound = soundOf(answer.mnemonic);
  // Одного avoid мало: на замере модель, получив отвергнутое «От», объявляла международным
  // следующее созвучие. Пояснение прямо во входе снимает это.
  const hint = { ...input, note: 'Это слово не интернациональное: ни один перевод не звучит как само слово. Найди обычное созвучие к началу слова или ударному слогу.' };
  const again = await ask(user, hint, sound ? [...avoid, sound] : avoid, RETRY_TEMPERATURE);
  if ('error' in again) return again;
  return fakeInternational(again.mnemonic, input.dictionary) ? { ...again, mnemonic: null } : again;
}

/** Одно обращение к модели и разбор ответа. Квота списывается, как только модель ответила. */
async function ask(
  user: User,
  input: ModelInput & { note?: string },
  avoid: string[],
  temperature: number
): Promise<Answer | { error: string }> {
  const item = { ...input, ...(avoid.length ? { avoid } : {}) };
  const result = await callAiEngine({
    sentence: JSON.stringify(item),
    systemPrompt: SYSTEM_PROMPT,
    model: MODEL,
    maxTokens: MAX_TOKENS,
    temperature,
  });
  if (!result.ok) return { error: 'Не получилось придумать подсказку — сервис ИИ сейчас недоступен' };
  recordAiUsage(user.id, `mnemonic:${item.word}`, false, result.usage);

  const answer = parseAnswer(result.analysis);
  if (!answer) {
    // Ветка молчала, и из-за этого причину отказа на проде пришлось доставать пробой изнутри
    // контейнера (2026-09-18, слово admit: модель вернула один и тот же объект дважды). Обращение
    // к модели к этому моменту уже оплачено, так что сам ответ стоит того, чтобы его увидеть.
    console.warn('[mnemonic] ответ модели не разобрался:', JSON.stringify(result.analysis));
    return { error: 'ИИ ответил не в том виде — попробуйте ещё раз' };
  }
  return answer;
}

/** Состояние подсказки для ответа API — то же, что список слов (progress.ts::toSavedWord). */
function stateOf(userId: string, word: string): MnemonicState {
  const shared = sharedRow(word);
  const vote = shared
    ? one('SELECT vote FROM mnemonic_votes WHERE user_id = ? AND word = ? AND version = ?', userId, word, Number(shared.version))
    : null;
  return {
    word,
    mnemonic: shared?.mnemonic == null ? null : String(shared.mnemonic),
    none: !!Number(shared?.none),
    vote: vote?.vote === 1 ? 1 : vote?.vote === -1 ? -1 : null,
  };
}

function modelInput(row: Row) {
  return {
    word: String(row.display || row.word),
    ...(row.base ? { base: String(row.base) } : {}),
    ...(row.pos ? { pos: String(row.pos) } : {}),
    dictionary: currentTranslations(row).slice(0, 5),
    ...(row.sentence ? { context: String(row.sentence) } : {}),
  };
}

function currentTranslations(row: Row): string[] {
  const value = parseJson(row.translations);
  return Array.isArray(value)
    ? censorTranslations(value.filter((t): t is string => typeof t === 'string'))
    : [];
}

function parseJson(raw: unknown): unknown {
  if (raw == null) return null;
  try {
    return JSON.parse(String(raw));
  } catch {
    return null;
  }
}

/**
 * Созвучие подсказки — то, что в начальных кавычках-ёлочках: «Пёр пёс»: … → «Пёр пёс». Модели
 * уходит в этом написании, с ё: так оно и звучит.
 */
function soundOf(mnemonic: string | null): string | null {
  const m = mnemonic?.match(/^\s*«([^»]{1,40})»/);
  return m ? m[1].trim() : null;
}

/**
 * Ключ для сравнения созвучий: без регистра, пробелов и дефисов, ё и э — как е. На замере модель
 * «обходила» запрет, меняя одну букву: «Пёр пэс» вместо отвергнутого «Пёр пёс».
 */
function soundKey(sound: string): string {
  return sound.toLowerCase().replace(/[ёэ]/g, 'е').replace(/[^a-zа-я]/g, '');
}

function repeats(mnemonic: string | null, rejectedKeys: string[]): boolean {
  const sound = soundOf(mnemonic);
  return !!sound && rejectedKeys.includes(soundKey(sound));
}

/**
 * Подсказка называет слово интернациональным, а её созвучия нет среди переводов. Ударения
 * словаря (U+0301) и ё не мешают: «моме́нт» из словаря — то же, что «Момент» в подсказке.
 */
function fakeInternational(mnemonic: string | null, dictionary: string[]): boolean {
  if (!mnemonic || !/интернациональн|международн/i.test(mnemonic)) return false;
  const sound = soundOf(mnemonic);
  if (!sound) return true;
  const norm = (t: string) => t.normalize('NFD').replace(/\u0301/g, '').normalize('NFC').toLowerCase().replace(/ё/g, 'е').trim();
  return !dictionary.some((t) => norm(t) === norm(sound));
}

/**
 * Подсказка из ответа модели: строка — подсказка, null — «созвучия нет», undefined — ответ
 * негодный. Ответ модели не принимается на веру, как и везде здесь. Кириллица обязательна:
 * подсказка по-английски бесполезна тому, для кого она составляется, а модель, сбившись на
 * язык промпта-примера, выдаёт именно её.
 */
function readMnemonic(raw: unknown): string | null | undefined {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string') return undefined;
  const mnemonic = raw.replace(/\s+/g, ' ').trim();
  if (!mnemonic) return null;
  if (mnemonic.length > MAX_MNEMONIC_CHARS || !/[а-яё]/i.test(mnemonic) || isObscene(mnemonic)) return undefined;
  return mnemonic;
}

function parseAnswer(text: string): Answer | null {
  let value = firstJsonValue(text);
  if (!value || typeof value !== 'object' || !('mnemonic' in value)) value = salvage(text);
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  // Ключа нет вовсе — это не «созвучия нет», а ответ не по форме.
  if (!('mnemonic' in v)) return null;
  const mnemonic = readMnemonic(v.mnemonic);
  if (mnemonic === undefined) return null;
  const usual = cleanUsual(v.usual).filter((t) => !isObscene(t));
  return { mnemonic, usual, usualPos: usual.length ? cleanPos(v.usualPos) : null };
}

/**
 * Если объект целиком не разобрался (мусорный токен модели оказался вне строки), вытаскиваем
 * только нужные поля — сами по себе они обычно целы, а обращение уже оплачено.
 */
function salvage(text: string): Record<string, unknown> | null {
  const field = (key: string, pattern: string): unknown => {
    const m = text.match(new RegExp(`"${key}"\\s*:\\s*(${pattern})`));
    if (!m) return undefined;
    try {
      return JSON.parse(m[1]);
    } catch {
      return undefined;
    }
  };
  const string = '"(?:[^"\\\\]|\\\\.)*"|null';
  const mnemonic = field('mnemonic', string);
  if (mnemonic === undefined) return null;
  return {
    mnemonic,
    usual: field('usual', '\\[[^\\]]*\\]|null'),
    usualPos: field('usualPos', string),
  };
}
