<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# AIWMC-Tutor

- Локальный запуск фронтенда и API, первый вход и настройка ИИ описаны в [README.md](README.md).
- Перед изменением учебного сценария или прав доступа откройте [карту архитектуры](docs/architecture.md).
- Проверка изменений — `npm run check`. Интерактивный сценарий — `npm run test:e2e`. Порядок установки Chromium и просмотра трассировки есть в [разделе проверок](README.md#проверки).
- Браузерные тесты используют временные файлы и отдельные профили. Для проверки прав доступа используйте тестовые аккаунты, EPUB и словарь из сценария.
