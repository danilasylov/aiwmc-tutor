/**
 * Справочник грамматики для вкладки /grammar.
 *
 * В отличие от книг и словаря, это содержимое написано руками и лежит прямо в коде, а не в
 * public/data: скрипты его не генерируют и перезаписать не могут. Чтобы добавить правило,
 * допишите объект в нужную тему — id должен быть уникальным по всему справочнику (он же якорь
 * в адресе страницы и ключ отметки «изучено» в localStorage).
 */

export type GrammarLevel = 'A1' | 'A2' | 'B1' | 'B2';

export interface GrammarExample {
  en: string;
  ru: string;
}

export interface GrammarRule {
  id: string;
  title: string;
  level: GrammarLevel;
  /** Суть в одну строку — видна под заголовком правила. */
  summary: string;
  /** Схема образования, по строке на форму: «have/has + V3». */
  formula?: string[];
  /** Объяснение, по абзацу на строку. */
  body: string[];
  examples: GrammarExample[];
  /** Типичная ошибка русскоязычных — самая полезная часть правила. */
  pitfall?: string;
}

export interface GrammarTopic {
  id: string;
  title: string;
  intro: string;
  rules: GrammarRule[];
}

export const GRAMMAR: GrammarTopic[] = [
  {
    id: 'tenses',
    title: 'Времена',
    intro:
      'Двенадцать времён — это всего три вопроса: когда (настоящее, прошлое, будущее), длится ли действие (Continuous) и важен ли его результат к какому-то моменту (Perfect).',
    rules: [
      {
        id: 'present-simple',
        title: 'Present Simple',
        level: 'A1',
        summary: 'Регулярные действия, факты, расписания.',
        formula: [
          'I / you / we / they work · he / she / it works',
          'I don’t work · he doesn’t work',
          'Do you work? · Does he work?',
        ],
        body: [
          'Употребляется для того, что происходит вообще, а не прямо сейчас: привычки, повторяющиеся действия, постоянные состояния, общие истины и расписания. Слова-подсказки: usually, always, often, never, every day, on Mondays.',
          'У he / she / it к глаголу добавляется -s: после -s, -sh, -ch, -x, -o пишется -es (goes, watches), после согласной + y меняется на -ies (study → studies).',
        ],
        examples: [
          { en: 'She drinks coffee every morning.', ru: 'Она пьёт кофе каждое утро.' },
          { en: 'The train leaves at seven.', ru: 'Поезд отправляется в семь.' },
          { en: 'He doesn’t like crowds.', ru: 'Он не любит толпу.' },
        ],
        pitfall:
          'В отрицании и вопросе окончание -s забирает do: He doesn’t like (не «doesn’t likes»), Does he like? (не «Does he likes?»).',
      },
      {
        id: 'present-continuous',
        title: 'Present Continuous',
        level: 'A1',
        summary: 'Действие в момент речи или во временный период.',
        formula: ['am / is / are + V-ing'],
        body: [
          'Прямо сейчас («I’m reading»), в этот период жизни («She’s studying law») или как временное отклонение от обычного («He’s working late this week»).',
          'Ещё одно частое значение — заранее назначенные планы: если известны время и участники, англичанин скажет о будущем именно этим временем.',
        ],
        examples: [
          { en: 'I’m reading a book about Rome.', ru: 'Я читаю книгу о Риме.' },
          { en: 'She’s staying with her aunt this month.', ru: 'В этом месяце она живёт у тёти.' },
          { en: 'We’re meeting Tom at six.', ru: 'Мы встречаемся с Томом в шесть (договорились).' },
        ],
        pitfall: 'Форма на -ing не живёт без be: не «I reading», а I am reading.',
      },
      {
        id: 'state-verbs',
        title: 'Глаголы состояния',
        level: 'A2',
        summary: 'know, want, like и другие обычно не бывают в Continuous.',
        body: [
          'Глаголы чувств, мнений и принадлежности описывают состояние, а не процесс, поэтому стоят в Simple: know, understand, believe, want, need, like, love, hate, prefer, mean, belong, own, seem, remember.',
          'Часть глаголов меняет смысл: think = считать (Simple) и обдумывать (Continuous), have = иметь (Simple) и есть/проводить (Continuous), see = видеть и встречаться.',
        ],
        examples: [
          { en: 'I don’t understand the question.', ru: 'Я не понимаю вопроса.' },
          { en: 'I think you’re right.', ru: 'Я думаю (считаю), что ты прав.' },
          { en: 'I’m thinking about your offer.', ru: 'Я обдумываю твоё предложение.' },
          { en: 'She’s having lunch.', ru: 'Она обедает.' },
        ],
        pitfall: '«Я хочу», «я знаю» всегда Simple: I want, I know — не «I’m wanting».',
      },
      {
        id: 'past-simple',
        title: 'Past Simple',
        level: 'A1',
        summary: 'Законченное действие в прошлом — основное время повествования.',
        formula: [
          'V-ed / вторая форма: worked, went, saw',
          'didn’t + V: didn’t work',
          'Did + подлежащее + V?: Did you work?',
        ],
        body: [
          'Действие целиком в прошлом, обычно с моментом времени: yesterday, last week, in 1999, two years ago, when I was a child. Именно в этом времени написана бо́льшая часть художественной прозы.',
          'Правильные глаголы получают -ed, неправильные нужно знать наизусть (go → went, take → took, write → wrote).',
        ],
        examples: [
          { en: 'He opened the door and went out.', ru: 'Он открыл дверь и вышел.' },
          { en: 'Did you see her yesterday?', ru: 'Ты видел её вчера?' },
          { en: 'I didn’t know that.', ru: 'Я этого не знал.' },
        ],
        pitfall:
          'После did глагол возвращается в словарную форму: Did you go? / I didn’t go — не «didn’t went».',
      },
      {
        id: 'past-continuous',
        title: 'Past Continuous',
        level: 'A2',
        summary: 'Длившееся действие в прошлом — фон для короткого события.',
        formula: ['was / were + V-ing'],
        body: [
          'Показывает, что действие уже шло в определённый момент прошлого. Часто идёт в паре с Past Simple: длинное действие — фон, короткое — событие, которое его прервало (when, while).',
        ],
        examples: [
          { en: 'I was reading when the phone rang.', ru: 'Я читал, когда зазвонил телефон.' },
          { en: 'It was raining all night.', ru: 'Всю ночь шёл дождь.' },
          {
            en: 'While she was cooking, he set the table.',
            ru: 'Пока она готовила, он накрывал на стол.',
          },
        ],
      },
      {
        id: 'present-perfect',
        title: 'Present Perfect',
        level: 'A2',
        summary: 'Прошлое, которое важно сейчас: результат, опыт, незакрытый период.',
        formula: ['have / has + V3 (третья форма)'],
        body: [
          'Три основных случая: виден результат («I’ve lost my keys» — ключей нет до сих пор), опыт вообще («Have you ever been to London?») и период, который ещё не кончился (today, this week, since 2019).',
          'Слова-подсказки: just, already, yet, ever, never, recently, since, for, so far.',
        ],
        examples: [
          { en: 'I’ve lost my keys.', ru: 'Я потерял ключи (и до сих пор без них).' },
          { en: 'Have you ever been to London?', ru: 'Ты когда-нибудь был в Лондоне?' },
          { en: 'She has lived here since 2019.', ru: 'Она живёт здесь с 2019 года.' },
        ],
        pitfall:
          'С точной точкой в прошлом Present Perfect невозможен: не «I have seen him yesterday», а I saw him yesterday.',
      },
      {
        id: 'perfect-vs-past',
        title: 'Present Perfect или Past Simple',
        level: 'B1',
        summary: 'Дело не в давности, а в том, закрыт ли период и важен ли итог сейчас.',
        body: [
          'Есть точка на линии прошлого (вчера, в 1999, когда я учился) — Past Simple. Важно сегодняшнее следствие или период ещё идёт — Present Perfect.',
          'Разговор часто начинается с Perfect и продолжается в Past Simple, когда появляются подробности: «I’ve been to Paris.» — «When did you go?»',
        ],
        examples: [
          { en: 'I’ve broken my arm.', ru: 'Я сломал руку (она в гипсе).' },
          { en: 'I broke my arm last summer.', ru: 'Я сломал руку прошлым летом.' },
          { en: 'Have you finished yet?', ru: 'Ты уже закончил?' },
        ],
        pitfall:
          'В американском варианте Past Simple часто стоит там, где британец скажет Perfect: Did you eat yet? вместо Have you eaten yet? Оба варианта нормальны.',
      },
      {
        id: 'present-perfect-continuous',
        title: 'Present Perfect Continuous',
        level: 'B1',
        summary: 'Процесс, который тянется до сих пор: «делаю уже сколько-то».',
        formula: ['have / has been + V-ing'],
        body: [
          'Подчёркивает длительность, а не результат: действие началось в прошлом и продолжается сейчас (или только что кончилось и оставило видимый след). Обычно с for, since, all day, how long.',
        ],
        examples: [
          { en: 'I’ve been waiting for an hour.', ru: 'Я жду уже час.' },
          { en: 'She’s been working here since May.', ru: 'Она работает здесь с мая.' },
          { en: 'Your eyes are red — have you been crying?', ru: 'Глаза красные — ты плакала?' },
        ],
        pitfall:
          '«Сколько всего» — Perfect Simple (I’ve read three books), «как долго» — Perfect Continuous (I’ve been reading all day).',
      },
      {
        id: 'past-perfect',
        title: 'Past Perfect',
        level: 'B1',
        summary: 'Прошлое до прошлого: что случилось раньше другого прошлого события.',
        formula: ['had + V3'],
        body: [
          'Нужен, когда порядок рассказа не совпадает с порядком событий: сначала называем позднее событие, потом — то, что было до него.',
          'Если события идут по порядку («he came in, sat down and opened the book»), Past Perfect не нужен — хватает Past Simple.',
        ],
        examples: [
          {
            en: 'The train had already left when we arrived.',
            ru: 'Поезд уже ушёл, когда мы приехали.',
          },
          {
            en: 'She realised she had met him before.',
            ru: 'Она поняла, что уже встречала его раньше.',
          },
        ],
      },
      {
        id: 'past-perfect-continuous',
        title: 'Past Perfect Continuous',
        level: 'B2',
        summary: 'Процесс, который длился до момента в прошлом.',
        formula: ['had been + V-ing'],
        body: [
          'То же, что Present Perfect Continuous, но точка отсчёта не «сейчас», а момент в прошлом: показывает, сколько действие уже длилось к тому моменту или чем объясняется прошлая ситуация.',
        ],
        examples: [
          {
            en: 'He had been driving for six hours when he finally stopped.',
            ru: 'Он ехал уже шесть часов, когда наконец остановился.',
          },
          { en: 'The ground was wet — it had been raining.', ru: 'Земля была мокрая — шёл дождь.' },
        ],
      },
      {
        id: 'future-will-going-to',
        title: 'will, be going to и планы',
        level: 'A2',
        summary: 'Решение сейчас — will, решение раньше — going to, договорённость — Continuous.',
        formula: ['will + V', 'am / is / are going to + V', 'am / is / are + V-ing'],
        body: [
          'will — решение, принятое в момент речи, обещание, отказ и нейтральный прогноз (I think, probably, maybe).',
          'be going to — намерение, о котором решили заранее, и предсказание по видимым сейчас признакам. Present Continuous — договорённость, где известны время и место.',
        ],
        examples: [
          { en: 'I’ll help you.', ru: 'Я помогу (решил прямо сейчас).' },
          { en: 'We’re going to buy a house.', ru: 'Мы собираемся купить дом (уже решили).' },
          {
            en: 'Look at those clouds — it’s going to rain.',
            ru: 'Посмотри на тучи — сейчас пойдёт дождь.',
          },
          { en: 'I’m flying to Berlin on Monday.', ru: 'В понедельник я лечу в Берлин.' },
        ],
      },
      {
        id: 'future-continuous-perfect',
        title: 'Future Continuous и Future Perfect',
        level: 'B2',
        summary: 'Что будет идти в момент будущего и что закончится к сроку.',
        formula: ['will be + V-ing', 'will have + V3', 'will have been + V-ing'],
        body: [
          'Future Continuous — действие будет в разгаре в названный момент. Future Perfect — действие завершится к сроку (by Friday, by then). Future Perfect Continuous — к сроку действие будет длиться столько-то времени.',
        ],
        examples: [
          {
            en: 'This time tomorrow I’ll be sitting on the beach.',
            ru: 'Завтра в это время я буду сидеть на пляже.',
          },
          { en: 'By Friday I’ll have finished the report.', ru: 'К пятнице я закончу отчёт.' },
          {
            en: 'In June we’ll have been living here for ten years.',
            ru: 'В июне будет десять лет, как мы здесь живём.',
          },
        ],
      },
    ],
  },
  {
    id: 'articles',
    title: 'Артикли',
    intro:
      'В русском артиклей нет, поэтому это самая частая ошибка. Логика простая: a/an — «один из многих», the — «тот самый, о котором мы оба знаем», без артикля — понятие вообще.',
    rules: [
      {
        id: 'article-a-an',
        title: 'a / an',
        level: 'A1',
        summary: 'Один из многих, впервые упомянутый предмет.',
        body: [
          'Ставится только перед исчисляемым существительным в единственном числе: предмет вводится в разговор впервые или неважно, какой именно. Также с профессиями и после what a, such a.',
          'an — перед гласным звуком, а не буквой: an hour, an honest man, но a university, a European city, a one-way ticket.',
        ],
        examples: [
          { en: 'She’s a doctor.', ru: 'Она врач.' },
          { en: 'I saw a dog in the yard.', ru: 'Я видел во дворе собаку.' },
          { en: 'It took an hour.', ru: 'Это заняло час.' },
        ],
        pitfall: 'Выбор a/an зависит от звука: a university (звук «ю»), an MP (звук «эм»).',
      },
      {
        id: 'article-the',
        title: 'the',
        level: 'A1',
        summary: 'Тот самый предмет — собеседник понимает, о каком речь.',
        body: [
          'Употребляем, когда предмет уже упоминался, единственный в этой ситуации или в мире, уточнён оборотом с of или придаточным, а также с превосходной степенью и порядковыми числительными.',
        ],
        examples: [
          {
            en: 'I bought a book. The book was about Rome.',
            ru: 'Я купил книгу. Книга была о Риме.',
          },
          { en: 'Close the door, please.', ru: 'Закрой, пожалуйста, дверь.' },
          {
            en: 'It was the best day of the summer.',
            ru: 'Это был лучший день лета.',
          },
        ],
      },
      {
        id: 'article-zero',
        title: 'Нулевой артикль',
        level: 'A2',
        summary: 'Понятие вообще, а не конкретный предмет.',
        body: [
          'Без артикля идут: множественное число и неисчисляемые в общем смысле, имена людей, языки, названия приёмов пищи, времена года и дни недели, транспорт с by, места «по назначению» (go to school, be in bed, at work, go home).',
        ],
        examples: [
          { en: 'Cats sleep a lot.', ru: 'Кошки много спят.' },
          { en: 'I love music.', ru: 'Я люблю музыку.' },
          { en: 'He goes to school by bus.', ru: 'Он ездит в школу на автобусе.' },
          { en: 'We had breakfast at eight.', ru: 'Мы завтракали в восемь.' },
        ],
        pitfall:
          '«Жизнь коротка» — Life is short, без the. The появляется, когда речь о конкретной жизни: the life of a sailor.',
      },
      {
        id: 'article-names',
        title: 'Артикль с названиями',
        level: 'B1',
        summary: 'the — с реками, морями, горными цепями и странами во множественном числе.',
        body: [
          'С the: реки, моря, океаны, каналы, горные цепи, группы островов, страны с «множественным» названием (the Netherlands, the USA, the United Kingdom), фамилии семей (the Browns), музеи, отели, газеты.',
          'Без артикля: континенты, большинство стран, города, улицы, отдельные горы и озёра, парки, аэропорты, вокзалы.',
        ],
        examples: [
          { en: 'We sailed down the Thames.', ru: 'Мы плыли вниз по Темзе.' },
          { en: 'He lives in the Netherlands.', ru: 'Он живёт в Нидерландах.' },
          { en: 'They flew from France to Japan.', ru: 'Они летели из Франции в Японию.' },
        ],
      },
    ],
  },
  {
    id: 'modals',
    title: 'Модальные глаголы',
    intro:
      'Модальные глаголы добавляют отношение: возможность, обязанность, разрешение, уверенность. Все они устроены одинаково — без -s, без to, без do.',
    rules: [
      {
        id: 'modal-basics',
        title: 'Как устроены модальные',
        level: 'A1',
        summary: 'Без -s в третьем лице, без to после себя, без do в вопросе.',
        formula: ['She can swim.', 'She can’t swim.', 'Can she swim?'],
        body: [
          'can, could, may, might, must, shall, should, will, would — одна форма на все лица. Следующий глагол стоит в словарной форме без to (кроме ought to, have to, be able to).',
          'Вопрос строится перестановкой, отрицание — частицей not, никакого вспомогательного do.',
        ],
        examples: [
          { en: 'He must go now.', ru: 'Ему нужно идти.' },
          { en: 'Could you repeat that?', ru: 'Не могли бы вы повторить?' },
        ],
        pitfall: 'Не бывает «she cans», «to can», «do you can» — только can she / she can’t.',
      },
      {
        id: 'can-could-able',
        title: 'can, could, be able to',
        level: 'A1',
        summary: 'Умение, возможность, разрешение и просьба.',
        body: [
          'can — умею, могу, можно, а также просьба. could — умение в прошлом, вежливая просьба и меньшая уверенность о будущем.',
          'be able to подставляют там, где у can нет формы: will be able to, have been able to, to be able to.',
          'Разовый успех в прошлом — was/were able to или managed to, а не could.',
        ],
        examples: [
          { en: 'I can drive.', ru: 'Я умею водить.' },
          { en: 'Could you pass the salt?', ru: 'Передайте, пожалуйста, соль.' },
          { en: 'When I was ten I could swim well.', ru: 'В десять лет я хорошо плавал.' },
          {
            en: 'We were able to open the door.',
            ru: 'Нам удалось открыть дверь.',
          },
        ],
      },
      {
        id: 'may-might',
        title: 'may / might',
        level: 'B1',
        summary: 'Возможно, но не точно; may — ещё и формальное разрешение.',
        body: [
          'may и might говорят о вероятности: might чуть менее уверенно. Отрицание — may not / might not (без сокращения mightn’t в письме).',
          'May I…? — вежливая просьба о разрешении, более формальная, чем Can I…?',
        ],
        examples: [
          { en: 'It may rain later.', ru: 'Позже может пойти дождь.' },
          { en: 'She might not come.', ru: 'Она, возможно, не придёт.' },
          { en: 'May I come in?', ru: 'Разрешите войти?' },
        ],
      },
      {
        id: 'must-have-to',
        title: 'must / have to и запрет',
        level: 'A2',
        summary: 'mustn’t — нельзя, don’t have to — не обязательно.',
        body: [
          'must — необходимость «изнутри» (я сам так решил) и уверенный вывод. have to — обязанность извне: правило, закон, обстоятельства. В прошлом у обоих одна форма — had to.',
          'Отрицания расходятся по смыслу полностью: mustn’t — запрет, don’t have to — отсутствие необходимости.',
        ],
        examples: [
          { en: 'I must call my mother.', ru: 'Мне надо позвонить маме.' },
          { en: 'I have to wear a uniform at work.', ru: 'На работе я обязан носить форму.' },
          { en: 'You mustn’t touch it.', ru: 'Это трогать нельзя.' },
          { en: 'You don’t have to come.', ru: 'Можешь не приходить.' },
        ],
        pitfall:
          'mustn’t и don’t have to — противоположности. «Тебе не нужно платить» — You don’t have to pay, а не You mustn’t pay (это «платить запрещено»).',
      },
      {
        id: 'should-had-better',
        title: 'should, ought to, had better',
        level: 'A2',
        summary: 'Совет разной силы.',
        body: [
          'should и ought to — обычный совет или мнение о правильном. had better (сокращённо ’d better) — настоятельный совет с намёком на неприятные последствия; после него глагол без to, отрицание — had better not.',
        ],
        examples: [
          { en: 'You should see a doctor.', ru: 'Тебе стоит сходить к врачу.' },
          { en: 'You’d better take an umbrella.', ru: 'Лучше возьми зонт.' },
          { en: 'We’d better not be late.', ru: 'Нам лучше не опаздывать.' },
        ],
      },
      {
        id: 'modal-perfect',
        title: 'Модальные + have + V3',
        level: 'B2',
        summary: 'Догадки и сожаления о прошлом.',
        formula: [
          'must have done — наверняка сделал',
          'can’t have done — не может быть, чтобы сделал',
          'might / may have done — возможно, сделал',
          'should have done — надо было (но не сделал)',
          'could have done — мог бы (но не сделал)',
        ],
        body: [
          'Конструкция переносит модальное значение в прошлое: степень уверенности в том, что уже случилось, или оценка несделанного.',
        ],
        examples: [
          { en: 'He must have forgotten.', ru: 'Он наверняка забыл.' },
          { en: 'You should have told me.', ru: 'Ты должен был мне сказать.' },
          { en: 'She can’t have seen us.', ru: 'Не может быть, чтобы она нас видела.' },
        ],
      },
      {
        id: 'used-to',
        title: 'used to, would, be used to',
        level: 'B1',
        summary: 'Раньше делал — и привык делать: разные конструкции.',
        formula: ['used to + V — раньше (а теперь нет)', 'be / get used to + V-ing — привык(ать)'],
        body: [
          'used to — регулярное действие или состояние в прошлом, которого больше нет. would + V годится только для повторяющихся действий в воспоминаниях, но не для состояний (нельзя «I would live there»).',
          'be used to — совсем другое: «привычен к чему-то». После to здесь предлог, поэтому дальше идёт -ing или существительное.',
        ],
        examples: [
          { en: 'I used to smoke.', ru: 'Раньше я курил.' },
          { en: 'Every summer we would go to the lake.', ru: 'Каждое лето мы ездили на озеро.' },
          { en: 'I’m used to getting up early.', ru: 'Я привык рано вставать.' },
        ],
        pitfall:
          'I used to work here — раньше работал. I’m used to working here — привык здесь работать.',
      },
    ],
  },
  {
    id: 'conditionals',
    title: 'Условные предложения',
    intro:
      'Четыре типа отличаются степенью реальности: от закона природы до несбывшегося прошлого. В придаточном с if будущее время не ставится никогда.',
    rules: [
      {
        id: 'conditional-zero',
        title: 'Нулевой тип',
        level: 'A2',
        summary: 'Всегда верно: законы природы и правила.',
        formula: ['If / When + Present Simple, Present Simple'],
        body: [
          'Описывает то, что происходит всякий раз при этом условии. If здесь можно заменить на when без потери смысла.',
        ],
        examples: [
          { en: 'If you heat ice, it melts.', ru: 'Если нагреть лёд, он тает.' },
          { en: 'If I drink coffee at night, I don’t sleep.', ru: 'Если я пью кофе на ночь, я не сплю.' },
        ],
      },
      {
        id: 'conditional-first',
        title: 'Первый тип',
        level: 'A2',
        summary: 'Реальное условие в будущем.',
        formula: ['If + Present Simple, will + V'],
        body: [
          'Условие вполне может исполниться, поэтому речь о настоящем будущем. Вместо will бывают can, may, must и повелительное наклонение: If you see him, tell him to call me.',
        ],
        examples: [
          { en: 'If it rains, we’ll stay home.', ru: 'Если пойдёт дождь, мы останемся дома.' },
          { en: 'She’ll be angry if you forget.', ru: 'Она разозлится, если ты забудешь.' },
        ],
        pitfall: 'После if будущего времени нет: не «if it will rain», а if it rains.',
      },
      {
        id: 'conditional-second',
        title: 'Второй тип',
        level: 'B1',
        summary: 'Нереальное или маловероятное настоящее — «если бы».',
        formula: ['If + Past Simple, would + V'],
        body: [
          'Ситуация вымышленная или крайне маловероятная. Прошедшее время здесь — не про прошлое, а знак нереальности.',
          'В устойчивом обороте If I were you («на твоём месте») используется were для всех лиц.',
        ],
        examples: [
          {
            en: 'If I had more time, I would learn Italian.',
            ru: 'Будь у меня больше времени, я бы выучил итальянский.',
          },
          { en: 'If I were you, I’d say no.', ru: 'На твоём месте я бы отказался.' },
        ],
      },
      {
        id: 'conditional-third',
        title: 'Третий тип',
        level: 'B2',
        summary: 'Несбывшееся прошлое и сожаление о нём.',
        formula: ['If + Past Perfect, would have + V3'],
        body: [
          'Условие уже не может исполниться — говорим о том, что было бы, поступи мы иначе. Отсюда оттенок упрёка или сожаления.',
        ],
        examples: [
          {
            en: 'If she had left earlier, she wouldn’t have missed the train.',
            ru: 'Если бы она вышла раньше, она бы не опоздала на поезд.',
          },
          {
            en: 'I would have called you if I had known.',
            ru: 'Я бы тебе позвонил, если бы знал.',
          },
        ],
      },
      {
        id: 'conditional-mixed-wish',
        title: 'Смешанный тип и wish',
        level: 'B2',
        summary: 'Прошлое условие → сегодняшнее следствие; жаль, что…',
        formula: [
          'If + Past Perfect, would + V (сейчас)',
          'wish + Past Simple — жаль, что сейчас не так',
          'wish + Past Perfect — жаль о прошлом',
          'wish + would — раздражает чужая привычка',
        ],
        body: [
          'Смешанный тип соединяет несбывшееся прошлое с настоящим результатом.',
          'Конструкции wish и if only устроены так же, как условные: шаг назад по времени означает нереальность.',
        ],
        examples: [
          {
            en: 'If I had studied medicine, I would be a doctor now.',
            ru: 'Если бы я выучился на медика, я был бы сейчас врачом.',
          },
          { en: 'I wish I knew the answer.', ru: 'Жаль, что я не знаю ответа.' },
          { en: 'I wish I hadn’t said that.', ru: 'Жаль, что я это сказал.' },
          { en: 'I wish you would stop shouting.', ru: 'Хоть бы ты перестал кричать.' },
        ],
      },
      {
        id: 'unreal-past',
        title: 'would rather, it’s time, as if',
        level: 'B2',
        summary: 'Прошедшее время там, где речь о настоящем, — знак нереальности.',
        formula: [
          'I’d rather + глагол — я бы предпочёл',
          'I’d rather you + V2 — я бы хотел, чтобы ты…',
          'It’s (high) time + подлежащее + V2',
          'as if / as though + V2 или were',
        ],
        body: [
          'Как и в wish и во втором типе условных, прошедшая форма здесь означает не прошлое, а нереальность или желательность.',
          'would rather о себе — с инфинитивом без to; о другом человеке — с подлежащим и прошедшим временем.',
          'It’s time we went значит «нам давно пора идти»: действие уже должно было случиться. Просто «пора» — It’s time to go.',
          'После as if / as though прошедшее подчёркивает, что впечатление неверное: He talks as if he knew everything — а на самом деле не знает.',
        ],
        examples: [
          { en: 'I’d rather stay at home tonight.', ru: 'Я бы лучше остался сегодня дома.' },
          { en: 'I’d rather you didn’t tell her.', ru: 'Я бы предпочёл, чтобы ты ей не говорил.' },
          { en: 'It’s high time you went to bed.', ru: 'Тебе давно пора спать.' },
          { en: 'She looked at me as if I were a ghost.', ru: 'Она смотрела на меня, будто я привидение.' },
        ],
        pitfall: 'Не «I’d rather you don’t» и не «It’s time we go» — нужна прошедшая форма: didn’t, went.',
      },
    ],
  },
  {
    id: 'passive',
    title: 'Пассивный залог',
    intro:
      'Пассив выводит на первое место того, с кем что-то делают. В английском он встречается заметно чаще, чем в русском, — особенно в книгах, новостях и инструкциях.',
    rules: [
      {
        id: 'passive-form',
        title: 'Образование пассива',
        level: 'B1',
        summary: 'be в нужном времени + третья форма глагола.',
        formula: [
          'Present Simple: is / are done',
          'Past Simple: was / were done',
          'Present Continuous: is / are being done',
          'Present Perfect: has / have been done',
          'Future: will be done',
          'С модальным: must be done',
        ],
        body: [
          'Меняется только be — смысловой глагол всегда стоит в третьей форме. Времени Perfect Continuous в пассиве практически нет, его избегают.',
        ],
        examples: [
          { en: 'The letter was written in 1890.', ru: 'Письмо было написано в 1890 году.' },
          { en: 'The room is being cleaned.', ru: 'Комнату сейчас убирают.' },
          {
            en: 'The book has been translated into twenty languages.',
            ru: 'Книгу перевели на двадцать языков.',
          },
        ],
      },
      {
        id: 'passive-use',
        title: 'Когда нужен пассив',
        level: 'B1',
        summary: 'Деятель неизвестен, неважен или очевиден.',
        body: [
          'Пассив выбирают, когда важнее объект, а не исполнитель: My bike was stolen — кто украл, неизвестно. Оборот с by добавляют, только если исполнитель по-настоящему важен.',
          'Русское «говорят», «здесь строят», «мне сказали» чаще всего переводится именно пассивом.',
        ],
        examples: [
          { en: 'My bike was stolen.', ru: 'У меня украли велосипед.' },
          { en: 'Hamlet was written by Shakespeare.', ru: '«Гамлета» написал Шекспир.' },
          { en: 'English is spoken here.', ru: 'Здесь говорят по-английски.' },
        ],
      },
      {
        id: 'passive-two-objects',
        title: 'Пассив с двумя дополнениями',
        level: 'B2',
        summary: 'give, tell, send, offer, show — вперёд обычно выходит человек.',
        body: [
          'Если у глагола два дополнения (кому и что), в пассиве подлежащим чаще становится человек. Вариант с предметом тоже возможен, но звучит формальнее.',
        ],
        examples: [
          { en: 'I was given a second chance.', ru: 'Мне дали второй шанс.' },
          { en: 'He was told the truth.', ru: 'Ему сказали правду.' },
          { en: 'We were shown the whole house.', ru: 'Нам показали весь дом.' },
        ],
      },
      {
        id: 'have-something-done',
        title: 'have / get something done',
        level: 'B2',
        summary: 'Сделать что-то чужими руками.',
        formula: ['have / get + предмет + V3'],
        body: [
          'Показывает, что действие выполнил кто-то другой по вашему заказу. Та же конструкция описывает неприятность, случившуюся с вами: I had my wallet stolen.',
        ],
        examples: [
          { en: 'I had my hair cut.', ru: 'Я подстригся (в парикмахерской).' },
          { en: 'We’re getting the kitchen painted.', ru: 'Нам красят кухню.' },
          { en: 'She had her wallet stolen.', ru: 'У неё украли кошелёк.' },
        ],
      },
    ],
  },
  {
    id: 'reported',
    title: 'Косвенная речь',
    intro:
      'Пересказывая чужие слова, англичанин сдвигает время на шаг назад и меняет слова-указатели. В книгах это встречается почти на каждой странице диалогов.',
    rules: [
      {
        id: 'reported-statements',
        title: 'Согласование времён',
        level: 'B1',
        summary: 'Present → Past, Past → Past Perfect, will → would.',
        formula: [
          'am / is / are → was / were',
          'do / does → did · did → had done',
          'will → would · can → could · must → had to',
        ],
        body: [
          'Меняются также указатели: this → that, here → there, today → that day, tomorrow → the next day, yesterday → the day before, now → then.',
          'Если сказанное всё ещё верно (общий факт, действующая договорённость), сдвиг необязателен: He said he lives in Rome.',
        ],
        examples: [
          {
            en: '“I’m tired,” she said. → She said she was tired.',
            ru: '«Я устала», — сказала она. → Она сказала, что устала.',
          },
          {
            en: '“I’ll call you.” → He said he would call me.',
            ru: '«Я тебе позвоню». → Он сказал, что позвонит мне.',
          },
        ],
      },
      {
        id: 'reported-questions',
        title: 'Косвенный вопрос',
        level: 'B1',
        summary: 'Прямой порядок слов, без do и без вопросительного знака.',
        formula: ['вопросительное слово / if + подлежащее + сказуемое'],
        body: [
          'Специальный вопрос вводится своим вопросительным словом, общий — союзами if или whether. Вспомогательный do исчезает, а его время переходит на смысловой глагол.',
        ],
        examples: [
          {
            en: '“Where do you live?” → He asked where I lived.',
            ru: '«Где ты живёшь?» → Он спросил, где я живу.',
          },
          {
            en: '“Are you ready?” → She asked if I was ready.',
            ru: '«Ты готов?» → Она спросила, готов ли я.',
          },
        ],
        pitfall:
          'Не «He asked where did I live»: в косвенном вопросе порядок слов такой же, как в утверждении.',
      },
      {
        id: 'reported-commands',
        title: 'Просьбы, приказы и say / tell',
        level: 'B1',
        summary: 'told me to wait; say something, tell somebody.',
        formula: ['tell / ask + кого + to + V', 'отрицание: not to + V'],
        body: [
          'Повелительное наклонение в косвенной речи превращается в инфинитив с to.',
          'say не требует адресата (he said that…), tell требует (he told me that…). Спросить — ask.',
        ],
        examples: [
          { en: 'She told me to wait.', ru: 'Она велела мне подождать.' },
          { en: 'He asked us not to be late.', ru: 'Он попросил нас не опаздывать.' },
          { en: 'He said he was busy. / He told me he was busy.', ru: 'Он сказал, что занят.' },
        ],
        pitfall: 'Не «he said me» — либо he said to me, либо he told me.',
      },
    ],
  },
  {
    id: 'ing-inf',
    title: 'Герундий и инфинитив',
    intro:
      'После одних глаголов идёт форма на -ing, после других — to + глагол, а у некоторых от выбора меняется смысл. Запоминать приходится списками, но списки короткие.',
    rules: [
      {
        id: 'verb-ing',
        title: 'Глаголы с -ing',
        level: 'B1',
        summary: 'enjoy, avoid, finish, mind, suggest, keep — и всё после предлога.',
        body: [
          'Список часто встречающихся: enjoy, avoid, finish, mind, suggest, keep, practise, imagine, deny, risk, can’t stand, can’t help, it’s worth.',
          'После любого предлога глагол принимает форму -ing: good at drawing, interested in learning, before leaving, instead of waiting.',
        ],
        examples: [
          { en: 'I enjoy reading.', ru: 'Мне нравится читать.' },
          { en: 'She’s good at drawing.', ru: 'Она хорошо рисует.' },
          { en: 'I’m looking forward to seeing you.', ru: 'Жду встречи с тобой.' },
        ],
        pitfall:
          'В look forward to и be used to «to» — предлог, а не частица инфинитива, поэтому дальше идёт -ing.',
      },
      {
        id: 'verb-to',
        title: 'Глаголы с to + инфинитив',
        level: 'B1',
        summary: 'want, decide, hope, promise, agree, refuse, learn.',
        body: [
          'Список: want, would like, hope, decide, plan, promise, agree, refuse, offer, learn, manage, seem, afford, pretend.',
          'Многие из них берут ещё и дополнение: want / ask / tell / allow / expect somebody to do something.',
        ],
        examples: [
          { en: 'He decided to leave.', ru: 'Он решил уйти.' },
          { en: 'I want you to know the truth.', ru: 'Я хочу, чтобы ты знал правду.' },
          { en: 'They refused to help.', ru: 'Они отказались помогать.' },
        ],
        pitfall:
          'Русское «хочу, чтобы ты…» передаётся оборотом want you to do, а не придаточным с that.',
      },
      {
        id: 'ing-or-to-meaning',
        title: 'Когда смысл меняется',
        level: 'B2',
        summary: 'stop doing ≠ stop to do, remember doing ≠ remember to do.',
        body: [
          'stop doing — бросить занятие; stop to do — прервать дело ради другого. remember / forget doing — про воспоминание; remember / forget to do — про то, что нужно не забыть сделать.',
          'try doing — попробовать способ; try to do — приложить усилие. regret doing — сожалеть о сделанном; regret to say — с сожалением сообщать.',
        ],
        examples: [
          { en: 'He stopped smoking.', ru: 'Он бросил курить.' },
          { en: 'He stopped to smoke.', ru: 'Он остановился, чтобы покурить.' },
          { en: 'Remember to lock the door.', ru: 'Не забудь запереть дверь.' },
          { en: 'I remember locking the door.', ru: 'Я помню, что запер дверь.' },
        ],
      },
      {
        id: 'bare-infinitive',
        title: 'Инфинитив без to',
        level: 'B2',
        summary: 'let / make somebody do, see / hear somebody do.',
        body: [
          'После модальных, а также после let и make дополнение сопровождается глаголом без to. У help допустимы оба варианта.',
          'После глаголов восприятия (see, hear, feel, watch) форма без to означает действие целиком, а -ing — что застали в процессе.',
        ],
        examples: [
          { en: 'She made me laugh.', ru: 'Она меня рассмешила.' },
          { en: 'Let me help you.', ru: 'Давай я помогу.' },
          { en: 'I saw him leave.', ru: 'Я видел, как он ушёл.' },
          { en: 'I saw him leaving.', ru: 'Я видел, как он уходил.' },
        ],
        pitfall: 'В пассиве to возвращается: He was made to wait.',
      },
    ],
  },
  {
    id: 'nouns',
    title: 'Существительные и количество',
    intro:
      'Здесь живут неисчисляемые существительные, из-за которых «advices» и «informations» выдают иностранца с первого предложения.',
    rules: [
      {
        id: 'plurals',
        title: 'Множественное число',
        level: 'A1',
        summary: '-s / -es и небольшой список исключений.',
        body: [
          'Обычно -s; после -s, -sh, -ch, -x, -o добавляется -es; согласная + y даёт -ies; -f / -fe часто переходит в -ves (leaf → leaves).',
          'Исключения: man → men, woman → women, child → children, foot → feet, tooth → teeth, mouse → mice, person → people. Не меняются: sheep, fish, series, aircraft.',
          'Только во множественном: trousers, jeans, scissors, glasses, clothes. Слово police и people требуют глагола во множественном числе.',
        ],
        examples: [
          { en: 'Two children were playing outside.', ru: 'Двое детей играли на улице.' },
          { en: 'The police are looking for him.', ru: 'Полиция его разыскивает.' },
        ],
      },
      {
        id: 'countable-uncountable',
        title: 'Исчисляемые и неисчисляемые',
        level: 'A2',
        summary: 'information, advice, news, money — всегда единственное число.',
        body: [
          'Неисчисляемые не имеют множественного числа и не берут a/an: information, advice, news, money, furniture, luggage, work, knowledge, bread, water, weather, traffic.',
          'Считать их можно только через меру: a piece of advice, two pieces of luggage, a glass of water, a bit of luck.',
        ],
        examples: [
          { en: 'The news is good.', ru: 'Новости хорошие.' },
          { en: 'He gave me some good advice.', ru: 'Он дал мне хороший совет.' },
          { en: 'We have a lot of work today.', ru: 'У нас сегодня много работы.' },
        ],
        pitfall:
          'Не бывает форм «informations», «advices», «moneys», «furnitures». И глагол при них в единственном числе: The news is, а не The news are.',
      },
      {
        id: 'quantifiers',
        title: 'much, many, few, little, some, any',
        level: 'A2',
        summary: 'much — к неисчисляемым, many — к исчисляемым; a few ≠ few.',
        formula: [
          'much / little / a little + неисчисляемое',
          'many / few / a few + исчисляемое во мн. числе',
          'a lot of, lots of, plenty of — с любыми',
        ],
        body: [
          'a few и a little значат «немного, но достаточно», а few и little без артикля — «мало, почти нет».',
          'some ставят в утверждениях и в вежливых предложениях (Would you like some tea?), any — в отрицаниях и вопросах.',
        ],
        examples: [
          { en: 'How much time do we have?', ru: 'Сколько у нас времени?' },
          { en: 'I have a few friends here.', ru: 'У меня здесь есть несколько друзей.' },
          { en: 'He has few friends.', ru: 'Друзей у него мало.' },
          { en: 'I don’t have any money.', ru: 'У меня нет денег.' },
        ],
      },
      {
        id: 'possessive',
        title: 'Притяжательный падеж',
        level: 'A2',
        summary: '’s — для людей, of — для предметов.',
        formula: ['Tom’s car · the children’s room · my parents’ house'],
        body: [
          'Апостроф с -s ставится к людям, животным, странам и организациям. Во множественном числе на -s апостроф идёт после: the girls’ school.',
          'Для неодушевлённых предметов используется оборот с of: the end of the street. Исключение — время и расстояние: today’s paper, a week’s holiday.',
        ],
        examples: [
          { en: 'This is my brother’s flat.', ru: 'Это квартира моего брата.' },
          { en: 'The title of the book is strange.', ru: 'Название книги странное.' },
        ],
      },
      {
        id: 'there-is-it-is',
        title: 'there is / there are и безличное it',
        level: 'A1',
        summary: 'there — «имеется», it — про погоду, время и расстояние.',
        formula: ['There is + ед. ч. · There are + мн. ч.', 'It is + погода / время / расстояние'],
        body: [
          'Оборот there is/are сообщает о существовании чего-то; после него идёт то, что существует, а формальным подлежащим служит there.',
          'It заполняет место подлежащего там, где в русском его нет вовсе: «холодно», «два часа», «далеко идти».',
        ],
        examples: [
          { en: 'There’s a problem.', ru: 'Есть проблема.' },
          { en: 'There were many people at the station.', ru: 'На вокзале было много народу.' },
          { en: 'It’s cold today.', ru: 'Сегодня холодно.' },
          { en: 'It takes two hours to get there.', ru: 'Дорога туда занимает два часа.' },
        ],
        pitfall:
          'Английское предложение почти всегда имеет подлежащее: «Сегодня холодно» — It’s cold today, а не «Is cold today».',
      },
      {
        id: 'reflexive-pronouns',
        title: 'myself, each other, one',
        level: 'A2',
        summary: 'Возвратные местоимения, взаимность и замена существительного.',
        formula: [
          'myself · yourself · himself · herself · itself · ourselves · yourselves · themselves',
          'by myself — сам, в одиночку',
          'each other / one another — друг друга',
          'one / ones — вместо повторённого существительного',
        ],
        body: [
          'Возвратное местоимение нужно, когда действие направлено на самого деятеля: He cut himself. Но многие глаголы, возвратные по-русски, в английском обходятся без него: feel, relax, wash, dress, meet, worry.',
          'myself ставят и для усиления: I did it myself — я сделал это сам. By myself значит «в одиночку, без помощи».',
          'each other — взаимное действие двух и более людей: They looked at each other. Не путать с themselves: They looked at themselves — каждый смотрел на себя.',
          'one / ones заменяют исчисляемое существительное, чтобы не повторять его: this one, the red ones.',
        ],
        examples: [
          { en: 'Help yourself to some tea.', ru: 'Угощайся чаем.' },
          { en: 'She lives by herself.', ru: 'Она живёт одна.' },
          { en: 'They hadn’t seen each other for years.', ru: 'Они не виделись много лет.' },
          { en: 'I don’t like this coat. Show me the blue one.', ru: 'Мне не нравится это пальто. Покажите синее.' },
        ],
        pitfall:
          'Не «I feel myself tired» и не «we met ourselves» — I feel tired, we met. «Себя чувствовать», «встречаться», «волноваться» по-английски не возвратные.',
      },
      {
        id: 'determiners',
        title: 'all, both, either, neither, each, every',
        level: 'B1',
        summary: 'Как сказать «все», «оба», «любой из двух», «ни один», «каждый».',
        formula: [
          'both / either / neither — о двух',
          'all / none — о трёх и больше',
          'each / every + единственное число',
          'both … and · either … or · neither … nor',
        ],
        body: [
          'Когда речь о двух, нужны both (оба), either (любой из двух, один или другой) и neither (ни тот ни другой). О трёх и больше — all и none.',
          'each и every требуют единственного числа: every day, each student. Every смотрит на группу целиком («все без исключения»), each — на каждого по отдельности; про двоих можно только each.',
          'neither уже содержит отрицание, поэтому глагол после него утвердительный. С of нужен артикль или местоимение: both of them, neither of the books, all of us.',
        ],
        examples: [
          { en: 'Both my parents are teachers.', ru: 'Оба моих родителя — учителя.' },
          { en: 'You can take either road.', ru: 'Можешь поехать по любой из двух дорог.' },
          { en: 'Neither of them said a word.', ru: 'Ни один из них не сказал ни слова.' },
          { en: 'Each child got a present.', ru: 'Каждый ребёнок получил подарок.' },
          { en: 'None of the windows were open.', ru: 'Ни одно окно не было открыто.' },
        ],
        pitfall:
          'Не «Neither of them didn’t come» — двойного отрицания в английском нет: Neither of them came. И не «every students» — every student.',
      },
    ],
  },
  {
    id: 'adjectives',
    title: 'Прилагательные и наречия',
    intro:
      'Сравнение, порядок определений и место наречия в предложении — то, что сильнее всего влияет на естественность речи.',
    rules: [
      {
        id: 'comparatives',
        title: 'Степени сравнения',
        level: 'A2',
        summary: 'Короткие слова получают -er / -est, длинные — more / most.',
        formula: [
          'big → bigger → the biggest',
          'interesting → more interesting → the most interesting',
          'good → better → best · bad → worse → worst · far → further → furthest',
        ],
        body: [
          'Односложные и двусложные на -y идут по первому пути (happy → happier), остальные — по второму. Конечная согласная после краткого гласного удваивается: hot → hotter.',
          'Перед превосходной степенью почти всегда стоит the.',
        ],
        examples: [
          { en: 'This room is bigger than mine.', ru: 'Эта комната больше моей.' },
          {
            en: 'It was the most interesting book I had read.',
            ru: 'Это была самая интересная книга из тех, что я читал.',
          },
        ],
        pitfall: 'Двойного сравнения не бывает: не «more bigger», а bigger.',
      },
      {
        id: 'as-as',
        title: 'as … as и другие сравнения',
        level: 'B1',
        summary: 'Такой же — as … as; не такой — not as / so … as.',
        formula: [
          'as + прилагательное + as',
          'twice / three times as … as',
          'the more … the better',
        ],
        body: [
          'Равенство передаётся конструкцией as … as, неравенство — not as … as или сравнительной степенью с than.',
          'Удвоенная сравнительная степень означает нарастание: warmer and warmer. Оборот the … the … связывает два изменения.',
        ],
        examples: [
          { en: 'She’s as tall as her brother.', ru: 'Она такая же высокая, как её брат.' },
          { en: 'It isn’t as cold as yesterday.', ru: 'Не так холодно, как вчера.' },
          { en: 'The sooner, the better.', ru: 'Чем раньше, тем лучше.' },
        ],
      },
      {
        id: 'adjective-order',
        title: 'Порядок прилагательных',
        level: 'B1',
        summary: 'Оценка → размер → возраст → форма → цвет → происхождение → материал.',
        formula: ['a lovely little old round French wooden table'],
        body: [
          'Носители не заучивают этот порядок, но нарушение сразу слышно. На практике подряд идут два-три определения, и запятая между ними не нужна.',
        ],
        examples: [
          { en: 'a beautiful old Italian car', ru: 'красивая старая итальянская машина' },
          { en: 'a small black leather bag', ru: 'маленькая чёрная кожаная сумка' },
        ],
      },
      {
        id: 'adverbs',
        title: 'Наречия и их место',
        level: 'A2',
        summary: '-ly к прилагательному; наречия частоты — перед смысловым глаголом.',
        body: [
          'Наречие образа действия обычно образуется прибавлением -ly: careful → carefully. Исключения: good → well, fast → fast, hard → hard, late → late.',
          'Наречия частоты (always, often, usually, never, sometimes) стоят перед смысловым глаголом, но после be и после вспомогательного.',
        ],
        examples: [
          { en: 'She sings beautifully.', ru: 'Она красиво поёт.' },
          { en: 'He speaks English well.', ru: 'Он хорошо говорит по-английски.' },
          { en: 'I always get up at seven.', ru: 'Я всегда встаю в семь.' },
          { en: 'She is always late.', ru: 'Она всегда опаздывает.' },
        ],
        pitfall:
          'hardly — не «упорно», а «едва»: I could hardly hear him. «Усердно работать» — work hard.',
      },
      {
        id: 'too-enough',
        title: 'too и enough',
        level: 'A2',
        summary: 'too — слишком, enough — достаточно; enough стоит после прилагательного.',
        formula: ['too + прилагательное', 'прилагательное + enough', 'enough + существительное'],
        body: [
          'too означает избыток, мешающий делу, enough — достаточность. Перед существительным enough идёт впереди, а после прилагательного или наречия — сзади.',
        ],
        examples: [
          { en: 'The coffee is too hot to drink.', ru: 'Кофе слишком горячий, чтобы пить.' },
          { en: 'She isn’t old enough to drive.', ru: 'Она недостаточно взрослая, чтобы водить.' },
          { en: 'We don’t have enough time.', ru: 'У нас недостаточно времени.' },
        ],
        pitfall: 'too — не «тоже» в этом значении и не усилитель: «очень хорошо» — very good, не too good.',
      },
      {
        id: 'ed-ing-adjectives',
        title: 'bored или boring',
        level: 'A2',
        summary: '-ed — что чувствует человек, -ing — что вызывает это чувство.',
        formula: ['-ed: I am bored — мне скучно', '-ing: the film is boring — фильм скучный'],
        body: [
          'Пары вроде bored / boring, interested / interesting, tired / tiring, surprised / surprising, frightened / frightening различаются направлением: -ed описывает состояние того, кто испытывает чувство, -ing — свойство того, что это чувство вызывает.',
          'Человек может быть и тем и другим: He is bored — ему скучно; He is boring — он зануда.',
        ],
        examples: [
          { en: 'I was so tired after the journey.', ru: 'Я так устал после дороги.' },
          { en: 'It was a tiring journey.', ru: 'Это была утомительная дорога.' },
          { en: 'She was frightened by the noise.', ru: 'Шум её напугал.' },
          { en: 'The story was really interesting.', ru: 'История была очень интересной.' },
        ],
        pitfall: '«Мне скучно» — I’m bored, а не «I’m boring»: так вы скажете, что вы скучный человек.',
      },
    ],
  },
  {
    id: 'prepositions',
    title: 'Предлоги',
    intro:
      'Предлоги почти не переводятся по словарю: они запоминаются связками со словами. Начните с трёх базовых наборов — время, место, направление.',
    rules: [
      {
        id: 'prep-time',
        title: 'Предлоги времени',
        level: 'A1',
        summary: 'at — точка, on — день, in — период.',
        formula: [
          'at 6 o’clock · at night · at the weekend',
          'on Monday · on 5 May · on Friday morning',
          'in July · in 2020 · in the morning · in two hours',
        ],
        body: [
          'От точки к периоду: at — момент, on — конкретный день или дата, in — месяц, год, сезон, часть суток и срок «через сколько».',
          'Перед next, last, this, every, tomorrow, yesterday предлог не ставится вовсе.',
        ],
        examples: [
          { en: 'The film starts at eight.', ru: 'Фильм начинается в восемь.' },
          { en: 'I’ll see you on Monday.', ru: 'Увидимся в понедельник.' },
          { en: 'She was born in 1994.', ru: 'Она родилась в 1994 году.' },
          { en: 'See you next week.', ru: 'Увидимся на следующей неделе.' },
        ],
      },
      {
        id: 'prep-place',
        title: 'Предлоги места',
        level: 'A1',
        summary: 'at — точка, in — внутри, on — на поверхности.',
        formula: [
          'at the bus stop · at home · at work · at the door',
          'in a box · in London · in the car',
          'on the table · on the wall · on the second floor · on a bus',
        ],
        body: [
          'at обозначает место как точку на карте или в маршруте, in — нахождение внутри объёма или в границах города и страны, on — контакт с поверхностью.',
          'Транспорт делится по традиции: in a car / in a taxi, но on a bus / on a train / on a plane.',
        ],
        examples: [
          { en: 'She’s waiting at the station.', ru: 'Она ждёт на вокзале.' },
          { en: 'The keys are in my pocket.', ru: 'Ключи у меня в кармане.' },
          { en: 'There’s a picture on the wall.', ru: 'На стене висит картина.' },
        ],
      },
      {
        id: 'prep-movement',
        title: 'Предлоги направления',
        level: 'A2',
        summary: 'to, into, out of, through, across, along.',
        body: [
          'to — направление к цели, into / out of — внутрь и наружу, onto / off — на поверхность и с неё, through — насквозь, across — поперёк, along — вдоль, towards — по направлению к.',
          'Со словом home предлог не нужен: go home, come home.',
        ],
        examples: [
          { en: 'He walked across the square.', ru: 'Он прошёл через площадь.' },
          { en: 'She got into the car.', ru: 'Она села в машину.' },
          { en: 'They went home early.', ru: 'Они рано ушли домой.' },
        ],
        pitfall:
          'arrive не берёт to: arrive in London (город, страна), arrive at the station (точка), но get to London.',
      },
      {
        id: 'verb-prepositions',
        title: 'Предлоги при глаголах',
        level: 'B1',
        summary: 'depend on, listen to, wait for — учить парами.',
        formula: [
          'depend on · listen to · wait for · look for · look after · belong to',
          'be afraid of · be interested in · be good at · be married to',
          'apologise for · believe in · think about · agree with somebody',
        ],
        body: [
          'Такие предлоги не выводятся из русского перевода, их запоминают вместе с глаголом. Особенно коварны те, где в русском предлога нет вообще: wait for somebody, listen to music.',
        ],
        examples: [
          { en: 'It depends on the weather.', ru: 'Это зависит от погоды.' },
          { en: 'We waited for the bus for an hour.', ru: 'Мы ждали автобус целый час.' },
          { en: 'She’s interested in history.', ru: 'Она интересуется историей.' },
        ],
        pitfall:
          'Не «wait somebody» и не «listen music»: wait for her, listen to the radio. И наоборот — answer the question, discuss the problem без предлога.',
      },
      {
        id: 'phrasal-verbs',
        title: 'Фразовые глаголы',
        level: 'B1',
        summary: 'Глагол + частица дают новое значение, и частица может стоять после дополнения.',
        formula: [
          'turn off the light · turn the light off · turn it off',
          'look after the children · look after them',
        ],
        body: [
          'Фразовый глагол — это глагол с частицей (up, down, out, off, on, away, back…), у которого значение часто нельзя вывести из частей: give up — бросить, put up with — терпеть, turn out — оказаться. Такие сочетания учат целиком, как отдельные слова; в читалке они выделяются как одно слово.',
          'У большинства переходных фразовых глаголов дополнение может стоять и после частицы, и между глаголом и частицей. Но если дополнение — местоимение (it, them, him), оно обязательно встаёт между ними.',
          'Есть неразделяемые глаголы, где частица на деле предлог: look after, come across, get over. У них дополнение всегда после частицы.',
          'Одна и та же пара может значить разное: take off — снять (одежду) и взлететь; make up — выдумать, помириться, накраситься. Смысл подсказывает контекст.',
        ],
        examples: [
          { en: 'She gave up smoking last year.', ru: 'Она бросила курить в прошлом году.' },
          { en: 'Put your coat on. — Put it on.', ru: 'Надень пальто. — Надень его.' },
          { en: 'I came across an old letter.', ru: 'Я наткнулся на старое письмо.' },
          { en: 'The rumour turned out to be true.', ru: 'Слух оказался правдой.' },
        ],
        pitfall: 'Не «turn off it» и не «pick up them» — местоимение ставится внутрь: turn it off, pick them up.',
      },
    ],
  },
  {
    id: 'questions',
    title: 'Вопросы и порядок слов',
    intro:
      'Порядок слов в английском жёсткий: он заменяет падежи. Поменять его местами, как в русском, нельзя — изменится смысл.',
    rules: [
      {
        id: 'word-order',
        title: 'Порядок слов в утверждении',
        level: 'A1',
        summary: 'Кто — что делает — что; потом как, где, когда.',
        formula: ['Подлежащее + сказуемое + дополнение + образ действия + место + время'],
        body: [
          'Между глаголом и прямым дополнением ничего не вставляют — обстоятельство уходит либо в конец, либо в начало предложения.',
        ],
        examples: [
          { en: 'She reads books every evening.', ru: 'Она читает книги каждый вечер.' },
          {
            en: 'We had dinner at a small restaurant last night.',
            ru: 'Вчера вечером мы ужинали в маленьком ресторане.',
          },
        ],
        pitfall: 'Не «I like very much this book», а I like this book very much.',
      },
      {
        id: 'questions-do',
        title: 'Вопросы с do и без него',
        level: 'A1',
        summary: 'Вспомогательный глагол выходит вперёд подлежащего.',
        formula: [
          'Do / Does / Did + подлежащее + V?',
          '(Вопросительное слово) + вспомогательный + подлежащее + V?',
          'be и модальные меняются местами с подлежащим сами',
        ],
        body: [
          'Если в утверждении нет вспомогательного глагола, его роль берёт do / does / did. При этом смысловой глагол теряет окончание и остаётся в словарной форме.',
          'Глагол be и модальные строят вопрос без do — простой перестановкой.',
        ],
        examples: [
          { en: 'Do you speak French?', ru: 'Ты говоришь по-французски?' },
          { en: 'Where does she work?', ru: 'Где она работает?' },
          { en: 'When did they leave?', ru: 'Когда они уехали?' },
          { en: 'Are you ready?', ru: 'Ты готов?' },
        ],
      },
      {
        id: 'subject-questions',
        title: 'Вопрос к подлежащему',
        level: 'A2',
        summary: 'Who / What в роли подлежащего — без do и без перестановки.',
        body: [
          'Когда вопросительное слово само является подлежащим, порядок слов остаётся утвердительным, а глагол стоит в форме третьего лица.',
        ],
        examples: [
          { en: 'Who called you?', ru: 'Кто тебе звонил?' },
          { en: 'What happened?', ru: 'Что случилось?' },
          { en: 'Who did you call?', ru: 'Кому ты звонил?' },
        ],
        pitfall: 'Сравните: Who called you? (кто звонил) и Who did you call? (кому звонили вы).',
      },
      {
        id: 'tags-short-answers',
        title: 'Разделительные вопросы и краткие ответы',
        level: 'B1',
        summary: 'Утверждение + отрицательный хвостик, и наоборот.',
        formula: [
          'You’re coming, aren’t you?',
          'She doesn’t smoke, does she?',
          'I am right, aren’t I? · Let’s go, shall we?',
        ],
        body: [
          'В хвостике повторяется вспомогательный глагол основной части с противоположным знаком и местоимением.',
          'На общий вопрос по-английски не отвечают одним yes или no — добавляют подлежащее и вспомогательный глагол.',
        ],
        examples: [
          { en: '— Do you like it? — Yes, I do.', ru: '— Тебе нравится? — Да.' },
          { en: '— Is she coming? — No, she isn’t.', ru: '— Она придёт? — Нет.' },
        ],
      },
      {
        id: 'so-neither-do-i',
        title: 'So do I, I think so',
        level: 'B1',
        summary: 'Короткие ответы, которые не повторяют сказанное.',
        formula: [
          'So + вспомогательный + подлежащее — «я тоже»',
          'Neither / Nor + вспомогательный + подлежащее — «я тоже нет»',
          'I think so · I hope not · I’m afraid so',
        ],
        body: [
          'Чтобы согласиться с утверждением, берут so и вспомогательный глагол из первой фразы (или do / does / did, если его не было), с обратным порядком слов. С отрицанием — neither или nor, и глагол стоит в утвердительной форме.',
          'Вместо целого придаточного после think, hope, expect, suppose, be afraid ставят so, а для отрицания — not: I hope not, хотя think и expect чаще отрицают так: I don’t think so.',
          'Глагол можно оборвать после вспомогательного или to, не повторяя остального: I’d like to. — You should. — She can’t, but I can.',
        ],
        examples: [
          { en: '— I love this book. — So do I.', ru: '— Обожаю эту книгу. — Я тоже.' },
          { en: '— I haven’t read it. — Neither have I.', ru: '— Я её не читал. — Я тоже.' },
          { en: '— Will it rain? — I hope not.', ru: '— Будет дождь? — Надеюсь, нет.' },
          { en: '— Are you coming? — I’d love to.', ru: '— Ты придёшь? — С удовольствием.' },
        ],
        pitfall: 'Не «Me too» на отрицание и не «Neither I don’t» — в ответ на «я не…» говорят Neither do I или Me neither.',
      },
    ],
  },
  {
    id: 'clauses',
    title: 'Придаточные и связки',
    intro:
      'Из этих конструкций собираются длинные предложения, которыми написаны книги: кто именно, при каком условии, несмотря на что.',
    rules: [
      {
        id: 'relative-clauses',
        title: 'Определительные придаточные',
        level: 'B1',
        summary: 'who — о людях, which — о предметах, that — о тех и других.',
        formula: ['who / that — люди', 'which / that — предметы', 'whose — чей', 'where, when'],
        body: [
          'Придаточное отвечает на вопрос «какой именно» и ставится сразу после существительного.',
          'Если союзное слово заменяет дополнение, его можно опустить: The book (that) I read was long. Если оно подлежащее — опускать нельзя.',
        ],
        examples: [
          {
            en: 'The man who lives next door is a doctor.',
            ru: 'Человек, который живёт по соседству, — врач.',
          },
          { en: 'The book I bought was expensive.', ru: 'Книга, которую я купил, была дорогой.' },
          { en: 'This is the house where I grew up.', ru: 'Вот дом, где я вырос.' },
        ],
      },
      {
        id: 'non-defining',
        title: 'Неопределительные придаточные',
        level: 'B2',
        summary: 'Уточнение в запятых — только who и which.',
        body: [
          'Такое придаточное добавляет попутную информацию, без которой предложение остаётся понятным. Оно выделяется запятыми.',
          'В нём нельзя использовать that и нельзя опускать союзное слово.',
        ],
        examples: [
          {
            en: 'My brother, who lives in Rome, is a chef.',
            ru: 'Мой брат, который живёт в Риме, — повар.',
          },
          {
            en: 'The novel, which was published in 1925, made him famous.',
            ru: 'Роман, изданный в 1925 году, принёс ему известность.',
          },
        ],
      },
      {
        id: 'time-condition-future',
        title: 'Будущее после when и if',
        level: 'A2',
        summary: 'После when, until, before, as soon as, if — настоящее время.',
        body: [
          'В придаточных времени и условия будущее выражается формой настоящего времени, хотя по-русски там стоит будущее.',
          'Исключение — придаточные дополнительные (косвенный вопрос): там when вводит не время, а вопрос, и will остаётся.',
        ],
        examples: [
          { en: 'I’ll call you when I arrive.', ru: 'Я позвоню тебе, когда приеду.' },
          { en: 'Wait here until he comes back.', ru: 'Подожди здесь, пока он не вернётся.' },
          { en: 'I don’t know when he will arrive.', ru: 'Я не знаю, когда он приедет.' },
        ],
        pitfall: 'Не «when I will arrive» в значении времени — только when I arrive.',
      },
      {
        id: 'linkers',
        title: 'Союзы и связки',
        level: 'B1',
        summary: 'because / because of, although / despite, so … that, unless.',
        formula: [
          'because + предложение · because of + существительное',
          'although / though + предложение · in spite of / despite + существительное или -ing',
          'so + прилагательное + that · such a + существительное + that',
        ],
        body: [
          'Разница внутри пар только грамматическая: после одних связок идёт целое предложение, после других — существительное.',
          'unless значит «если не»: после него отрицание уже не нужно.',
        ],
        examples: [
          { en: 'We stayed home because it was raining.', ru: 'Мы остались дома, потому что шёл дождь.' },
          { en: 'Although it was raining, we went out.', ru: 'Хотя шёл дождь, мы вышли.' },
          { en: 'In spite of the rain, we went out.', ru: 'Несмотря на дождь, мы вышли.' },
          { en: 'Unless you hurry, you’ll be late.', ru: 'Если не поторопишься, опоздаешь.' },
        ],
        pitfall: 'Не «because of it was raining» и не «although the rain» — связки не взаимозаменяемы.',
      },
      {
        id: 'purpose-in-case',
        title: 'so that, in case, whoever',
        level: 'B1',
        summary: 'Цель, предосторожность и «кто бы ни», «что бы ни».',
        formula: [
          'to / in order to + глагол — чтобы (тот же деятель)',
          'so that + can / could / would — чтобы (другой деятель)',
          'in case + настоящее — на случай, если',
          'whoever · whatever · wherever · however — кто / что / где / как бы ни',
        ],
        body: [
          'Цель с тем же деятелем выражают инфинитивом: I went out to buy bread. Если деятель меняется или нужен модальный глагол — so that.',
          'in case — не «если», а «на случай, если»: действие совершается заранее, независимо от того, случится ли событие. Будущее после него, как и после if, выражается настоящим.',
          'Слова на -ever значат «любой, неважно какой»: whatever happens — что бы ни случилось; however hard he tried — как он ни старался.',
        ],
        examples: [
          { en: 'Speak louder so that everyone can hear you.', ru: 'Говори громче, чтобы все тебя слышали.' },
          { en: 'Take an umbrella in case it rains.', ru: 'Возьми зонт на случай дождя.' },
          { en: 'Whatever you do, don’t open the door.', ru: 'Что бы ты ни делал, не открывай дверь.' },
          { en: 'However hard he tried, he couldn’t sleep.', ru: 'Как он ни старался, уснуть не мог.' },
        ],
        pitfall:
          'Не путайте in case и if: Take an umbrella in case it rains — бери в любом случае; Take an umbrella if it rains — бери, только если пойдёт дождь.',
      },
    ],
  },
  {
    id: 'literary',
    title: 'Книжные конструкции',
    intro:
      'В разговоре их почти не услышишь, а в книгах они на каждой странице: так авторы сжимают предложение, расставляют акценты и нагнетают напряжение.',
    rules: [
      {
        id: 'participle-clauses',
        title: 'Причастные обороты',
        level: 'B2',
        summary: 'Walking home, she… · Having finished, he… · Exhausted, he… — вместо целого придаточного.',
        formula: [
          'V-ing — одновременно, деятель тот же: Walking home, she saw…',
          'Having + V3 — сначала одно, потом другое: Having finished, he left',
          'V3 — пассивный смысл: Written in 1850, the novel…',
        ],
        body: [
          'Причастный оборот заменяет придаточное времени, причины или способа действия, когда подлежащее у обеих частей одно. Русские аналоги — деепричастный («идя домой») и причастный («написанный в 1850 году») обороты.',
          'Форма с -ing — активная и обычно одновременная. Having + V3 показывает, что одно действие закончилось раньше другого. Форма V3 — пассивная: с объектом что-то сделали.',
          'Оборот бывает и после существительного вместо определительного придаточного: the man sitting by the window = the man who is sitting…; a letter written in pencil = a letter that was written…',
        ],
        examples: [
          { en: 'Opening the door, she saw a stranger.', ru: 'Открыв дверь, она увидела незнакомца.' },
          { en: 'Having read the letter, he burned it.', ru: 'Прочитав письмо, он сжёг его.' },
          { en: 'Exhausted, he fell asleep at once.', ru: 'Измученный, он сразу уснул.' },
          { en: 'Not knowing what to say, I kept silent.', ru: 'Не зная, что сказать, я промолчал.' },
          { en: 'The girl sitting by the fire was his sister.', ru: 'Девушка, сидевшая у камина, была его сестрой.' },
        ],
        pitfall:
          'Подлежащее у оборота и у главной части должно совпадать. «Walking home, the rain started» значит, что домой шёл дождь; правильно — Walking home, I got caught in the rain.',
      },
      {
        id: 'inversion',
        title: 'Инверсия: Never had I…',
        level: 'B2',
        summary: 'После отрицательного слова в начале — вопросительный порядок слов.',
        formula: [
          'Never / Rarely / Seldom + вспомогательный + подлежащее',
          'Hardly / No sooner + had + подлежащее + V3 … when / than',
          'Not only + вспомогательный + подлежащее … but also',
          'Had I known… = If I had known… · Should you need… = If you need…',
        ],
        body: [
          'Если предложение начинается с отрицательного или ограничительного наречия (never, rarely, seldom, hardly, little, not only, only then, not until), подлежащее и вспомогательный глагол меняются местами, как в вопросе. Это звучит книжно и эмфатически.',
          'Hardly … when и No sooner … than значат «едва …, как»: оба действия в прошлом, первое — в Past Perfect.',
          'В условных предложениях if можно убрать, поставив вперёд had, should или were: Had I known, I would have come. Это та же условная конструкция, только торжественнее.',
        ],
        examples: [
          { en: 'Never had I seen such a beautiful place.', ru: 'Никогда ещё я не видел такого красивого места.' },
          { en: 'Hardly had we arrived when it began to rain.', ru: 'Едва мы приехали, как пошёл дождь.' },
          {
            en: 'Not only did he lie, but he also stole the money.',
            ru: 'Он не только солгал, но и украл деньги.',
          },
          { en: 'Little did she know what awaited her.', ru: 'Она и не подозревала, что её ждёт.' },
          { en: 'Had I known, I would have helped.', ru: 'Знай я об этом, я бы помог.' },
        ],
        pitfall:
          'Без вспомогательного глагола инверсии не бывает: не «Never I had seen» и не «Not only he lied», а Never had I seen, Not only did he lie — do появляется, как в вопросе.',
      },
      {
        id: 'cleft-emphasis',
        title: 'It was … who, What I need is…',
        level: 'B2',
        summary: 'Как выделить главное слово, если интонации на письме нет.',
        formula: [
          'It is / was + выделенное + who / that …',
          'What + подлежащее + глагол + is / was …',
          'do / does / did + глагол — усиление',
        ],
        body: [
          'По-русски логическое ударение ставят голосом или порядком слов. В английском порядок жёсткий, поэтому выделяют конструкцией: It was John who broke the window — разбил именно Джон, а не кто-то другой.',
          'Конструкция с what выносит главное в конец: What I need is a holiday — «что мне нужно, так это отпуск».',
          'Вспомогательный do в утверждении добавляет «действительно, всё-таки»: I do like him; He did call, but you were out.',
        ],
        examples: [
          { en: 'It was her smile that I remembered.', ru: 'Запомнилась мне именно её улыбка.' },
          { en: 'It wasn’t until midnight that he came home.', ru: 'Он вернулся домой только в полночь.' },
          { en: 'What surprised me was his silence.', ru: 'Удивило меня его молчание.' },
          { en: 'I do understand how you feel.', ru: 'Я правда понимаю, что ты чувствуешь.' },
        ],
        pitfall:
          'It was … that не всегда «это было»: It was in Paris that they met — «познакомились они именно в Париже», а не «это было в Париже, что…».',
      },
    ],
  },
];
