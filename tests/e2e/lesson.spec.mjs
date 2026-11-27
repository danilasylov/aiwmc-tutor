import { devices, expect, test } from '@playwright/test';
import { cacheExercises, practiceWords } from './fixtures.mjs';

const password = 'test-only-password';
const tutorLogin = 'tutor';
const studentName = 'Ученица QA';
const studentLogin = 'student.qa';

async function json(response, status) {
  expect(response.status(), await response.text()).toBe(status);
  return response.json();
}

async function activate(page, url, login) {
  await page.goto(url);
  const username = page.getByLabel('Логин', { exact: true });
  if (await username.isEditable()) await username.fill(login);
  await page.getByLabel('Новый пароль').fill(password);
  await page.getByLabel('Повторите пароль').fill(password);
  await page.getByRole('checkbox', { name: /условия использования/ }).check();
  await page.getByRole('checkbox', { name: /согласие на обработку/ }).check();
  await page.getByRole('button', { name: 'Активировать аккаунт' }).click();
  await expect(page).toHaveURL('/');
}

function mirrorText(tutor, text) {
  return expect(tutor.locator('.mirror-viewport').getByText(text, { exact: false }).first()).toBeVisible();
}

async function expectMirrorRatio(tutor, { width, height }) {
  const frame = tutor.getByRole('region', { name: 'Экран ученика' });
  await expect(frame).toBeVisible();
  await expect.poll(async () => {
    const box = await frame.boundingBox();
    return box ? box.width / box.height : 0;
  }).toBeCloseTo(width / height, 2);
}

test('Урок от приглашения до завершения зеркала и восстановления доступа', async ({ browser, page: tutor, baseURL }) => {
  const invite = process.env.AIWMC_E2E_INVITE;
  const epub = process.env.AIWMC_E2E_EPUB;
  const database = process.env.AIWMC_E2E_DATABASE;
  if (!baseURL || !invite || !epub || !database) throw new Error('Запустите сценарий через npm run test:e2e');

  const headers = { Origin: baseURL };
  const phoneViewport = { width: 450, height: 720 };
  const studentContext = await browser.newContext({ ...devices['iPhone 13'], baseURL, viewport: phoneViewport });
  const otherContext = await browser.newContext({ baseURL });
  const student = await studentContext.newPage();
  const other = await otherContext.newPage();
  const errors = [];
  for (const page of [tutor, student, other]) page.on('pageerror', (error) => errors.push(error.message));
  // Произношение подгружается при выборе слова. Для этого сценария достаточно браузерного синтеза.
  await studentContext.route('**/api/audio/**', (route) => route.fulfill({ status: 404 }));

  let studentId;
  try {
    await test.step('Репетитор выдаёт, заменяет и передаёт одноразовое приглашение', async () => {
      await activate(tutor, invite, tutorLogin);
      await tutor.getByRole('link', { name: 'Мои ученики' }).click();
      await tutor.getByLabel('Имя ученика').fill(studentName);
      await tutor.getByRole('button', { name: 'Создать приглашение' }).click();
      const invitationField = tutor.getByLabel('Ссылка для ' + studentName);
      await expect(invitationField).toBeVisible();
      const previousInvite = await invitationField.inputValue();
      await tutor.getByRole('button', { name: 'Новая ссылка' }).click();
      await expect(invitationField).not.toHaveValue(previousInvite);
      const studentInvite = await invitationField.inputValue();
      expect(new URL(studentInvite).origin).toBe(baseURL);
      await other.goto(previousInvite);
      await expect(other.getByText(/Ссылка использована или истекла/)).toBeVisible();
      expect((await otherContext.request.get(studentInvite)).status()).toBe(200);
      await activate(student, studentInvite, studentLogin);
      const replay = await otherContext.request.post('/api/auth/invite', {
        headers,
        data: {
          token: new URL(studentInvite).pathname.split('/').at(-1),
          login: 'duplicate',
          password,
          acceptTerms: true,
          acceptPdn: true,
        },
      });
      expect(replay.status()).toBe(410);

      studentId = (await json(await studentContext.request.get('/api/account'), 200)).user.id;
      const secondInvite = await json(await tutor.request.post('/api/teach/students', {
        headers, data: { name: 'Другой ученик' },
      }), 201);
      await activate(other, secondInvite.url, 'other.qa');
      expect((await otherContext.request.get('/api/teach/students/' + studentId)).status()).toBe(403);
      expect((await studentContext.request.get('/words/train/quiz')).status()).toBe(404);
      expect((await studentContext.request.get('/about')).status()).toBe(404);
    });

    await test.step('Ученик открывает личную EPUB, видит перевод и сохраняет слово', async () => {
      await expect(student.locator('main a[href^="/books/"]')).toHaveCount(31);
      await expect(student.getByRole('link', { name: /Alice's Adventures in Wonderland/ })).toBeVisible();
      await student.getByRole('button', { name: 'Добавить книгу' }).click();
      const upload = student.waitForResponse((response) => (
        new URL(response.url()).pathname === '/api/books' && response.request().method() === 'POST'
      ));
      await student.locator('input[type=file]').setInputFiles(epub);
      const { id: bookId } = await json(await upload, 200);
      await student.getByRole('link', { name: /Тестовая книга/ }).click();
      const chapterLink = student.locator('a[href^="/read/"]').first();
      await chapterLink.click();
      await student.locator('.reading .w').filter({ hasText: /^morning$/ }).first().click();
      await expect(student.locator('.bar .ru').first()).toContainText('утро');
      await student.getByRole('button', { name: 'Сохранить слово' }).click();
      await expect.poll(async () => (await json(await studentContext.request.get('/api/words'), 200)).words.morning).toBeDefined();

      const chapterId = new URL(student.url()).pathname.split('/').at(-1);
      expect((await tutor.request.get(`/api/books/${bookId}/chapters/${chapterId}`)).status()).toBe(404);
      await student.getByRole('button', { name: 'Разбор предложения (ИИ)' }).click();
      await expect(student.locator('.analysis-result')).toHaveText('Тестовый разбор №1');
      const data = { sentence: await student.locator('.analysis-sentence').innerText() };
      const cached = await json(await studentContext.request.post('/api/sentence-analysis', { headers, data }), 200);
      expect(cached.analysis).toBe('Тестовый разбор №1');
      const isolated = await json(await otherContext.request.post('/api/sentence-analysis', { headers, data }), 200);
      expect(isolated.analysis).toBe('Тестовый разбор №2');
      await student.getByRole('button', { name: 'Закрыть', exact: true }).click();
    });

    await test.step('Зеркало появляется после согласия в выбранной вкладке', async () => {
      await tutor.goto('/teach/' + studentId);
      await tutor.getByRole('button', { name: /^Слова/ }).click();
      await expect(tutor.getByText('morning', { exact: true })).toBeVisible();
      await tutor.getByRole('button', { name: 'Наблюдать урок' }).click();
      const anotherTab = await studentContext.newPage();
      await anotherTab.goto('/dashboard');
      await student.bringToFront();
      const allow = student.getByRole('button', { name: 'Показать урок' });
      await expect(allow).toBeVisible();
      const otherPrompt = anotherTab.getByRole('button', { name: 'Показать урок' });
      await expect(otherPrompt).toBeVisible();
      await expect(tutor.locator('.mirror-viewport')).toHaveCount(0);
      const unrelated = await json(await otherContext.request.get('/api/mirror?tab=1111111111111111'), 200);
      expect(unrelated.status).toBe('idle');
      await allow.click();
      await mirrorText(tutor, 'morning');
      await expect(tutor.locator('.mirror-viewport .reading .w').first()).toBeVisible();
      await expect(otherPrompt).toHaveCount(0);
      await expect(tutor.locator('.mirror-viewport')).toHaveAttribute('inert', '');
      await expect(anotherTab.getByRole('button', { name: 'Остановить показ' })).toHaveCount(0);
      await anotherTab.close();
    });

    await test.step('Зеркало телефона сохраняет пропорции при повороте и в полноэкранном режиме', async () => {
      const viewport = tutor.locator('.mirror-viewport');
      await expect(tutor.locator('.mirror-observer-head [role="status"]')).toHaveText('Читалка · Телефон');
      await expectMirrorRatio(tutor, phoneViewport);
      const landscape = { width: phoneViewport.height, height: phoneViewport.width };
      await student.setViewportSize(landscape);
      await expectMirrorRatio(tutor, landscape);
      await student.setViewportSize(phoneViewport);
      await expectMirrorRatio(tutor, phoneViewport);
      await expect(viewport.locator('.bar .ru').first()).toContainText('утро');
      function translationAlignment() {
        return viewport.evaluate((element) => {
          const bar = element.querySelector('.bar-scroll').getBoundingClientRect();
          const reading = element.querySelector('.reading');
          const text = reading.getBoundingClientRect();
          const style = getComputedStyle(reading);
          return Math.max(
            Math.abs(bar.left - (text.left + parseFloat(style.paddingLeft))),
            Math.abs(bar.right - (text.right - parseFloat(style.paddingRight))),
          );
        });
      }
      const enter = tutor.getByRole('button', { name: 'На весь экран' });
      const exit = tutor.getByRole('button', { name: 'Выйти из полноэкранного режима' });
      const fullscreen = tutor.locator('.mirror-screen:fullscreen');
      await expect.poll(translationAlignment).toBeLessThan(1);
      await enter.click();
      await expect(fullscreen).toBeVisible();
      await expectMirrorRatio(tutor, phoneViewport);
      await expect.poll(translationAlignment).toBeLessThan(1);
      await exit.click();
      await expect(fullscreen).toHaveCount(0);
      await expect(enter).toBeVisible();
      await expect(viewport.locator('.bar .ru').first()).toContainText('утро');
    });

    await test.step('Репетитор видит ответы в четырёх тренажёрах и теряет доступ после остановки', async () => {
      for (const [word, translation] of practiceWords) {
        await json(await studentContext.request.put('/api/words', {
          headers,
          data: { word: {
            word, p: 'сущ.', r: [translation], sentence: `They remembered the ${word} very clearly.`,
            starredAt: new Date().toISOString(),
          } },
        }), 200);
      }
      cacheExercises(database, studentId);

      const finish = student.getByRole('link', { name: 'Закончить' });
      await student.locator('a.to-chapters').click();
      await student.getByRole('link', { name: 'Мои слова', exact: false }).click();
      await expect(student.locator('.train-mode-title')).toHaveText([
        'Карточки', 'Пропуск в предложении', 'Мнемоника', 'Сопоставление',
      ]);

      await student.getByRole('link', { name: /Карточки/ }).click();
      await expect(tutor.getByRole('heading', { name: 'Обе стороны карточки' })).toBeVisible();
      await expect(student.locator('.review-answer')).toHaveCount(0);
      await student.locator('.review-card').click({ position: { x: 90, y: 45 } });
      await expect(student.locator('.review-answer')).toBeVisible();
      await student.locator('button.grade').nth(2).click();
      await finish.click();

      await student.getByRole('link', { name: /Пропуск в предложении/ }).click();
      const answerBox = student.getByRole('textbox', { name: 'Слово по-английски' });
      await expect(answerBox).toBeVisible();
      const correct = tutor.locator('.mirror-answer .cloze strong').first();
      await expect(correct).toBeVisible();
      const answer = await correct.textContent();
      expect(answer).toBeTruthy();
      await expect(student.locator('.cloze-gap')).toHaveCount(1);
      await answerBox.fill(answer);
      await expect(tutor.locator('.mirror-answer')).toContainText('Ввод ученика: ' + answer);
      await student.getByRole('button', { name: 'Проверить ответ' }).click();
      await expect(student.getByText('Верно', { exact: true })).toBeVisible();
      await finish.click();

      await student.getByRole('link', { name: /Мнемоника/ }).click();
      await expect(tutor.getByRole('heading', { name: 'Слово и ассоциация' })).toBeVisible();
      await expect(student.locator('.review-answer')).toHaveCount(0);
      await finish.click();

      await student.getByRole('link', { name: /Сопоставление/ }).click();
      await student.getByRole('button', { name: /Начать/ }).click();
      await expect(tutor.getByRole('heading', { name: 'Правильные пары' })).toBeVisible();
      expect(await tutor.locator('.mirror-answer li').count()).toBeGreaterThanOrEqual(4);
      await student.locator('.match-item.en').first().click();
      await expect(tutor.locator('.mirror-viewport .match-item.en[aria-pressed=true]')).toBeVisible();

      await student.getByRole('link', { name: 'Дашборд' }).click();
      await mirrorText(tutor, 'Слов прочитано');
      await student.getByRole('link', { name: 'Грамматика' }).click();
      await mirrorText(tutor, 'Грамматика');
      await student.getByRole('link', { name: 'Библиотека' }).click();
      await student.getByRole('link', { name: /Тестовая книга/ }).scrollIntoViewIfNeeded();
      await mirrorText(tutor, 'Тестовая книга');
      await student.getByRole('heading', { name: 'Библиотека' }).scrollIntoViewIfNeeded();
      await student.getByRole('link', { name: 'Аккаунт' }).click();
      await expect(tutor.getByText('Ученик переключает экран или приостановил показ')).toBeVisible();
      await student.getByRole('button', { name: 'Остановить показ' }).click();
      await expect(tutor.getByText('Показ завершён или запрос отклонён')).toBeVisible();
      await expect(tutor.locator('.mirror-viewport')).toHaveCount(0);
    });

    await test.step('Показ планшета и компьютера сохраняет пропорции их окон', async () => {
      const storageState = await studentContext.storageState();
      const tablet = {
        ...devices['iPad Pro 11'],
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
      };
      for (const [device, label] of [[tablet, 'Планшет'], [devices['Desktop Chrome'], 'Компьютер']]) {
        const context = await browser.newContext({ ...device, baseURL, storageState });
        try {
          const viewer = await context.newPage();
          await viewer.goto('/dashboard');
          await tutor.getByRole('button', { name: 'К ученику' }).click();
          await tutor.getByRole('button', { name: 'Наблюдать урок' }).click();
          await viewer.getByRole('button', { name: 'Показать урок' }).click();
          await expect(tutor.locator('.mirror-observer-head [role="status"]')).toHaveText('Дашборд · ' + label);
          await expectMirrorRatio(tutor, device.viewport);
          await viewer.getByRole('button', { name: 'Остановить показ' }).click();
          await expect(tutor.getByRole('button', { name: 'К ученику' })).toBeVisible();
        } finally {
          await context.close();
        }
      }
    });

    await test.step('Сброс пароля сохраняет прогресс и завершает старый сеанс', async () => {
      const reset = await json(await tutor.request.post('/api/teach/students/' + studentId, {
        headers, data: { purpose: 'reset' },
      }), 200);
      const recovered = await browser.newContext({ baseURL });
      try {
        await json(await recovered.request.post('/api/auth/invite', {
          headers,
          data: { token: new URL(reset.url).pathname.split('/').at(-1), password: password + '-new' },
        }), 200);
        expect((await studentContext.request.get('/api/words')).status()).toBe(401);
        expect((await json(await recovered.request.get('/api/account'), 200)).user.login).toBe(studentLogin);
        const { words } = await json(await recovered.request.get('/api/words'), 200);
        expect(Object.keys(words).length).toBeGreaterThanOrEqual(5);
        expect(Object.values(words).some((word) => word.srs.reps > 0)).toBe(true);
        expect((await json(await recovered.request.get('/api/ai-quota'), 200)).limit).toBe(100);
        await json(await recovered.request.patch('/api/account', { headers }), 200);
        expect((await tutor.request.get('/api/teach/students/' + studentId)).status()).toBe(404);
      } finally {
        await recovered.close();
      }
    });

    await test.step('Репетитор меняет логин и пароль во вкладке «Аккаунт»', async () => {
      const credentialsPath = '/api/account/credentials';
      const login = 'tutor.updated';
      const newPassword = password + '-updated';
      const secondSession = await browser.newContext({ baseURL });
      try {
        const data = { login, currentPassword: password, newPassword };
        expect((await secondSession.request.patch(credentialsPath, { headers, data })).status()).toBe(401);
        expect((await otherContext.request.patch(credentialsPath, { headers, data })).status()).toBe(403);
        await json(await secondSession.request.post('/api/auth/login', {
          headers, data: { login: tutorLogin, password },
        }), 200);

        await tutor.getByRole('link', { name: 'Аккаунт' }).click();
        const account = tutor.getByRole('region', { name: 'Логин и пароль' });
        const username = account.getByLabel('Логин', { exact: true });
        const currentPassword = account.getByLabel('Текущий пароль');
        const newPasswordField = account.getByLabel('Новый пароль', { exact: true });
        const repeat = account.getByLabel('Повторите новый пароль');
        const save = account.getByRole('button', { name: 'Сохранить изменения' });
        await expect(username).toHaveValue(tutorLogin);
        await username.fill(studentLogin);
        await currentPassword.fill('wrong-password');
        await save.click();
        await expect(account.getByRole('alert')).toHaveText('Текущий пароль неверен');
        await currentPassword.fill(password);
        await save.click();
        await expect(account.getByRole('alert')).toHaveText('Этот логин уже занят');
        await username.fill(login.toUpperCase());
        await save.click();
        await expect(account.getByRole('status')).toHaveText('Изменения сохранены');
        await expect(tutor.getByText(`Репетитор · ${login}`, { exact: true })).toBeVisible();
        expect((await json(await secondSession.request.get('/api/account'), 200)).user.login).toBe(login);

        await currentPassword.fill(password);
        await newPasswordField.fill(newPassword);
        await repeat.fill(password);
        await save.click();
        await expect(account.getByRole('alert')).toHaveText('Новые пароли не совпадают');
        await repeat.fill(newPassword);
        await save.click();
        await expect(account.getByRole('status')).toHaveText('Изменения сохранены');
        expect((await secondSession.request.get('/api/account')).status()).toBe(401);
        await tutor.reload();
        await expect(username).toHaveValue(login);

        for (const old of [{ login: tutorLogin, password: newPassword }, { login, password }]) {
          expect((await secondSession.request.post('/api/auth/login', { headers, data: old })).status()).toBe(401);
        }
        await tutor.getByRole('button', { name: 'Выйти' }).click();
        await expect(tutor).toHaveURL('/login');
        await tutor.getByLabel('Логин', { exact: true }).fill(login);
        await tutor.getByLabel('Пароль', { exact: true }).fill(newPassword);
        await tutor.getByRole('button', { name: 'Войти' }).click();
        await expect(tutor).toHaveURL('/');
        await expect(tutor.getByRole('link', { name: 'Мои ученики' })).toBeVisible();
        expect((await tutor.request.get('/api/teach/students')).status()).toBe(200);
      } finally {
        await secondSession.close();
      }
    });

    expect(errors).toEqual([]);
  } finally {
    await otherContext.close();
    await studentContext.close();
  }
});
