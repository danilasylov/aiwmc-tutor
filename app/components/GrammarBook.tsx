'use client';

import { useEffect, useRef, useState } from 'react';
import { GRAMMAR } from '../lib/grammar';
import { countLearned, toggleLearned, useLearnedRules } from '../lib/grammar-progress';
import { speak } from '../lib/speech';
import type { MouseEvent } from 'react';
import type { GrammarRule } from '../lib/grammar';
import { CheckIcon, PlusIcon, SpeakerIcon } from './icons';

/** Все правила справочника одной лентой — они же уроки, пронумерованные насквозь. */
const LESSONS = GRAMMAR.flatMap((topic) => topic.rules.map((rule) => ({ topic, rule })));
const LESSON_NO = new Map(LESSONS.map((lesson, i) => [lesson.rule.id, i + 1]));
const ALL_IDS = LESSONS.map((lesson) => lesson.rule.id);

/**
 * Якоря для «магнита» в порядке документа. Заголовок темы стоит выше своего первого урока, и
 * без него переход к теме подсвечивал бы последний урок предыдущего раздела.
 */
const ANCHORS = GRAMMAR.flatMap((topic) => [
  { id: topic.id, lesson: topic.rules[0].id },
  ...topic.rules.map((rule) => ({ id: rule.id, lesson: rule.id })),
]);

/** Линия, по которой определяется текущий урок: чуть ниже верха окна. */
const ACTIVE_LINE = 140;

export default function GrammarBook() {
  const learned = useLearnedRules();
  const [activeId, setActiveId] = useState(ALL_IDS[0]);
  const sideRef = useRef<HTMLElement>(null);

  // «магнит»: при прокрутке подсвечиваем последний урок, чей заголовок ушёл выше линии
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      let current = ANCHORS[0].lesson;
      for (const anchor of ANCHORS) {
        const el = document.getElementById(anchor.id);
        if (!el) continue;
        // якоря идут в порядке документа — как только дошли до ещё не начавшегося, дальше не смотрим
        if (el.getBoundingClientRect().top > ACTIVE_LINE) break;
        current = anchor.lesson;
      }
      setActiveId(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  // На узком экране .grammar-side — горизонтальная лента разделов прямо под шапкой (.nav), и
  // должна вставать на её место, когда та уезжает вверх при скролле (см. .chapter-head/Nav.tsx).
  // Раньше это было CSS-переменной, которую Nav.tsx переписывал на documentElement на каждый
  // кадр скролла, — оттуда и рывки: запись custom property на :root форсирует пересчёт стилей
  // всего документа, а не только самой шапки. Здесь вместо этого просто читаем реальный нижний
  // край шапки (getBoundingClientRect — без побочных пересчётов чужих стилей) и пишем в
  // style.top только своего элемента, в том же кадре, что и сам скролл шапки.
  useEffect(() => {
    const side = sideRef.current;
    if (!side) return;
    const nav = document.querySelector<HTMLElement>('.nav');
    if (!nav) return;
    const mobile = window.matchMedia('(max-width: 900px)');
    let frame = 0;
    const update = () => {
      frame = 0;
      side.style.top = mobile.matches ? `${Math.max(0, nav.getBoundingClientRect().bottom)}px` : '';
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  // подтягиваем боковую колонку к активному уроку — но только её саму, не окно целиком,
  // иначе scrollIntoView начнёт двигать страницу и драться с «магнитом» выше
  useEffect(() => {
    const side = sideRef.current;
    if (!side) return;
    if (side.scrollHeight > side.clientHeight) {
      const active = side.querySelector<HTMLElement>('.side-lesson.active');
      if (active) {
        const top = active.offsetTop - side.clientHeight / 2;
        side.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
      }
    } else if (side.scrollWidth > side.clientWidth) {
      // узкий экран: колонка превратилась в горизонтальную ленту разделов
      const chip = side.querySelector<HTMLElement>('.side-topic.open .side-topic-name');
      if (chip) {
        const left = chip.offsetLeft - side.clientWidth / 2;
        side.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
      }
    }
  }, [activeId]);

  const activeTopicId = LESSONS.find((lesson) => lesson.rule.id === activeId)?.topic.id;
  const done = learned ? countLearned(learned, ALL_IDS) : 0;

  // при клике по теме подсвечиваем её первый урок, иначе колонка схлопнется на предыдущем разделе
  const jump = (id: string, lessonId: string = id) => (e: MouseEvent) => {
    e.preventDefault();
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    history.replaceState(null, '', `#${id}`);
    setActiveId(lessonId);
  };

  const toggle = (ruleId: string) => toggleLearned(ruleId);

  return (
    <main className="grammar-layout">
      <div className="grammar-main">
        <h1>Грамматика</h1>
        <p className="author">
          {ALL_IDS.length} уроков по порядку — от времён до сложных предложений.
          {learned && ` Изучено: ${done}.`}
        </p>

        {GRAMMAR.map((topic, ti) => (
          <section key={topic.id} id={topic.id} className="lesson-group">
            <h2>
              <span className="group-no">Тема {ti + 1}</span>
              {topic.title}
            </h2>
            <p className="group-intro">{topic.intro}</p>

            {topic.rules.map((rule) => (
              <Lesson
                key={rule.id}
                rule={rule}
                no={LESSON_NO.get(rule.id) ?? 0}
                done={!!learned?.[rule.id]}
                onToggle={() => toggle(rule.id)}
              />
            ))}
          </section>
        ))}
      </div>

      <aside className="grammar-side" ref={sideRef}>
        {learned && (
          <p className="side-progress">
            Изучено {done} из {ALL_IDS.length}
          </p>
        )}

        <nav className="side-topics">
          {GRAMMAR.map((topic, ti) => {
            const open = topic.id === activeTopicId;
            const count = learned ? countLearned(learned, topic.rules.map((r) => r.id)) : 0;
            return (
              <div key={topic.id} className={open ? 'side-topic open' : 'side-topic'}>
                <a
                  href={`#${topic.id}`}
                  onClick={jump(topic.id, topic.rules[0].id)}
                  className="side-topic-name"
                >
                  <span className="n">{ti + 1}</span>
                  <span className="t">{topic.title}</span>
                  <span className="c">
                    {learned ? `${count}/${topic.rules.length}` : topic.rules.length}
                  </span>
                </a>
                {/* раскрыт только текущий раздел — иначе шестьдесят пунктов в колонке */}
                {open && (
                  <ol className="side-lessons">
                    {topic.rules.map((rule) => (
                      <li key={rule.id}>
                        <a
                          href={`#${rule.id}`}
                          onClick={jump(rule.id)}
                          className={rule.id === activeId ? 'side-lesson active' : 'side-lesson'}
                        >
                          <span className="n">{LESSON_NO.get(rule.id)}</span>
                          <span className="t">{rule.title}</span>
                          {learned?.[rule.id] && (
                            <span className="tick">
                              <CheckIcon />
                            </span>
                          )}
                        </a>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            );
          })}
        </nav>
      </aside>
    </main>
  );
}

function Lesson({
  rule,
  no,
  done,
  onToggle,
}: {
  rule: GrammarRule;
  no: number;
  done: boolean;
  onToggle: () => void;
}) {
  return (
    <article id={rule.id} className={done ? 'lesson done' : 'lesson'}>
      <div className="lesson-head">
        <span className="lesson-no">Урок {no}</span>
        <span className="level">{rule.level}</span>
      </div>
      <h3>{rule.title}</h3>
      <p className="rule-summary">{rule.summary}</p>

      {rule.formula && (
        <ul className="formula">
          {rule.formula.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      )}

      {rule.body.map((paragraph, i) => (
        <p key={i} className="rule-body">
          {paragraph}
        </p>
      ))}

      <ul className="examples">
        {rule.examples.map((ex) => (
          <li key={ex.en}>
            <div className="line">
              <span className="en">{ex.en}</span>
              <button
                type="button"
                className="speak"
                aria-label="Произнести"
                onClick={() => speak(ex.en)}
              >
                <SpeakerIcon />
              </button>
            </div>
            <span className="ru">{ex.ru}</span>
          </li>
        ))}
      </ul>

      {rule.pitfall && (
        <p className="pitfall">
          <b>Частая ошибка</b>
          {rule.pitfall}
        </p>
      )}

      <div className="rule-foot">
        <button type="button" className={done ? 'save on' : 'save'} onClick={onToggle}>
          {done ? <CheckIcon /> : <PlusIcon />}
          изучено
        </button>
      </div>
    </article>
  );
}
