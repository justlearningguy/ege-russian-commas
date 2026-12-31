# Фоновая статистика обучения

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Цель** — собрать семь показателей без изменений интерфейса.
**Архитектура** — новые сигналы в локальном журнале, расчёт сводки по истории и журналу при экспорте.
**Стек** — React, TypeScript, IndexedDB, node:test, Playwright.
**Спецификация** — [Автоматическая статистика](../../analysis.md).

## Ограничения

Изменения только в github. Прежние поля JSON и хранилища сохраняются. Нет сетевых запросов, новых окон и отслеживания клавиш.

## Риски

- Неполный ввод и время в фоне не должны создавать ложных изменений.
- Повторная попытка не должна подменять первую.
- Отсутствие старого журнала не означает отсутствие подсказок.
- Знакомая карточка не считается переносом на новый пример.
- Дубли журнала и импорт старого JSON не меняют число попыток.

## 1. Вариант до отправки

- [x] Тесты src/tests/revision.test.mjs на паузу 2000 мс, изменение выбора, допечатывание и альтернативы.
- [x] Реализовать src/engine/revision.ts, интегрировать в src/components/Trainer.tsx и src/sync/checks.ts. Сохранять в exam поле revision, в correction — usedHint. Проверить тесты.

## 2. Повторные ошибки и новые примеры

- [x] Написать src/tests/recurrence.test.mjs с проверками границ 3, 7, 14, 30 дней и пропуска подсказок при переносе.
- [x] Реализовать recurrence(history,unknownUids) в src/engine/recurrence.ts и повторить тесты.

## 3. Темп и занятия

- [x] В src/tests/tempo.test.mjs проверить малую выборку, паузы, раздельные номера и исключение таймера.
- [x] Реализовать tempo(history,unknownUids) в src/engine/tempo.ts с использованием focusDrops, повторить тесты.

## 4. Единая выгрузка

- [x] В src/tests/analysis.test.mjs проверить объединение по UID, несколько причин, старые данные, дубли, импорт.
- [x] Добавить src/engine/analysis.ts и подключить к src/components/Settings.tsx, не менять экран профиля.
- [x] Проверить сценарий в браузерах, npm test, npm run build, git diff --check.
