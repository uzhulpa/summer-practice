# Онлайн-библиотека

Веб-приложение для поиска книг через открытое API [Open Library](https://openlibrary.org)
с возможностью оставлять комментарии, ставить лайки, формировать список чтения и
управлять профилем.

Регистрация — с подтверждением e-mail по коду. Лайки обновляются в реальном
времени через WebSocket. Метаданные и поисковые запросы к Open Library кэшируются
в Redis.

---

## Содержание

- [Возможности](#возможности)
- [Технологии](#технологии)
- [Структура репозитория](#структура-репозитория)
- [Архитектура](#архитектура)
- [Переменные окружения](#переменные-окружения)
- [Запуск через Docker (рекомендуется)](#запуск-через-docker-рекомендуется)
- [Локальный запуск (без Docker)](#локальный-запуск-без-docker)
- [Миграции базы данных](#миграции-базы-данных)
- [Документация API](#документация-api)
- [WebSocket](#websocket)
- [Порты](#порты)
- [Частые проблемы](#частые-проблемы)

---

## Возможности

- Поиск книг (по названию, автору или общим запросом) с пагинацией.
- Страница книги: описание, обложка, лайки в реальном времени, комментарии.
- Регистрация с подтверждением e-mail (6-значный код) и восстановление пароля.
- Личный кабинет: смена логина/пароля, статистика.
- Список чтения со статусами «Хочу прочитать / Читаю сейчас / Прочитано»,
  фильтром и поиском.
- Страница лайков и история комментариев с поиском.

---

## Технологии

**Клиент:** React, TypeScript, Vite, React Router, Tailwind CSS, Axios,
React Hook Form + Zod, Socket.IO client.

**Сервер:** Node.js, Express 5, TypeScript, Drizzle ORM + PostgreSQL,
Redis (кэш + очередь), BullMQ, Socket.IO, JWT, bcrypt, Zod, Swagger UI.

**Воркер писем:** отдельный сервис на BullMQ + Nodemailer (SMTP).

---

## Структура репозитория

```
.
├── client/          # Фронтенд (React + Vite)
├── server/          # REST API + WebSocket
│   ├── src/
│   ├── drizzle/     # Миграции БД (Drizzle)
│   ├── docs/        # Подробные доки по каждому набору маршрутов (.md)
│   └── openapi.yaml # OpenAPI-спека (отдаётся Swagger UI на /api/docs)
├── email-worker/    # Фоновый воркер отправки писем (BullMQ consumer)
└── docker-compose.yml
```

---

## Архитектура

```
┌──────────┐      HTTP / WebSocket     ┌───────────────┐
│  client  │ ────────────────────────► │    server     │
│ (Vite)   │ ◄──────────────────────── │ Express + IO  │
└──────────┘                           └──────┬────────┘
                                              │
                    ┌─────────────────────────┼───────────────────────┐
                    ▼                          ▼                       ▼
              ┌───────────┐            ┌──────────────┐        ┌──────────────┐
              │ PostgreSQL│            │    Redis      │        │ Open Library │
              │ (Drizzle) │            │ кэш + очередь │        │  (внешний)   │
              └───────────┘            └──────┬───────┘        └──────────────┘
                                              │ BullMQ
                                              ▼
                                      ┌────────────────┐   SMTP   ┌─────────┐
                                      │  email-worker  │ ───────► │  почта  │
                                      └────────────────┘          └─────────┘
```

Сервер построен по слоям: **routes → controllers → services → repositories**.
Письма подтверждения/восстановления кладутся в очередь BullMQ (Redis) и
отправляются отдельным воркером — основной поток запросов не блокируется.

---

## Переменные окружения

Для каждого сервиса есть `.env.example` — скопируйте его в `.env` и заполните.

### `server/.env`

| Переменная | Описание | Пример |
|---|---|---|
| `APP_PORT` | Порт сервера | `8080` |
| `APP_HOST` | Хост | `localhost` |
| `DATABASE_URL` | Строка подключения к PostgreSQL (в проде — transaction-пулер Supabase `:6543`) | `postgresql://user:pass@host:6543/postgres` |
| `MIGRATION_DATABASE_URL` | Подключение **для миграций** (session-пулер `:5432` / прямое; transaction-пулер `:6543` не поддерживает DDL) | `postgresql://user:pass@host:5432/postgres` |
| `ACCESS_TOKEN_SECRET` | Секрет для подписи JWT | `super-secret` |
| `ACCESS_TOKEN_EXPIRES_IN` | Время жизни токена | `2d` |
| `BCRYPT_SALT_ROUNDS` | Раунды bcrypt | `10` |
| `REDIS_URL` | Подключение к Redis | `redis://default:pass@localhost:6379` |
| `CACHE_TTL` | TTL кэша Open Library (мс) | `86400000` |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` / `SMTP_USER` / `SMTP_PASSWORD` | SMTP (использует сервер, если шлёт письма напрямую) | — |

> В `docker-compose.yml` `REDIS_URL` и `CLIENT_URL` переопределяются на адреса
> внутри compose-сети (`library-redis`, и т.д.) — задавать их вручную не нужно.

### `email-worker/.env`

| Переменная | Описание | Пример |
|---|---|---|
| `REDIS_URL` | Тот же Redis, что у сервера (общая очередь) | `redis://default:pass@localhost:6379` |
| `EMAIL_QUEUE_NAME` | Имя очереди BullMQ (должно совпадать с сервером) | `email-queue` |
| `WORKER_CONCURRENCY` | Параллелизм обработки | `5` |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` / `SMTP_USER` / `SMTP_PASS` | Параметры SMTP | — |
| `MAIL_FROM` | Адрес отправителя | `no-reply@library.local` |

### `client/.env`

| Переменная | Описание | Пример |
|---|---|---|
| `VITE_API_URL` | Базовый URL API | `http://localhost:8080/api` |

---

## Запуск через Docker (рекомендуется)

Требуется Docker + Docker Compose.

```bash
# 1. Заполнить .env для server и email-worker (client-URL задаётся build-аргументом)
cp server/.env.example server/.env
cp email-worker/.env.example email-worker/.env

# 2. Собрать и поднять весь стек
docker compose up -d --build

# 3. Логи
docker compose logs -f server
```

Поднимаются 4 контейнера: `library-redis`, `library-server`, `library-email-worker`,
`library-client`. Сервер при старте автоматически применяет миграции
(`drizzle-kit migrate`) и стартует, даже если миграции не удалось применить.

После старта:
- Клиент — http://localhost:5173
- API — http://localhost:8080/api
- Swagger UI — http://localhost:8080/api/docs

> ⚠️ Исходники «запекаются» в образ (`COPY . .`), hot-reload нет. После изменений
> в `server/**` нужно пересобрать образ:
> `docker compose up -d --build server` (и аналогично `client` / `email-worker`).

---

## Локальный запуск (без Docker)

Нужны Node.js 22+, запущенный PostgreSQL и Redis.

```bash
# Redis (пример через Docker)
docker run -d -p 6379:6379 redis:7-alpine \
  redis-server --requirepass my_secure_password

# Сервер
cd server && npm install && npm run dev        # http://localhost:8080

# Воркер писем (в отдельном терминале)
cd email-worker && npm install && npm run dev

# Клиент (в отдельном терминале)
cd client && npm install && npm run dev        # http://localhost:5173
```

`npm run dev` в каждом сервисе использует `tsx watch` / Vite с hot-reload.

---

## Миграции базы данных

Миграции лежат в `server/drizzle/` (Drizzle ORM). Конфиг — `server/drizzle.config.ts`,
он берёт `MIGRATION_DATABASE_URL` (с фолбэком на `DATABASE_URL`).

```bash
cd server
npx drizzle-kit generate   # сгенерировать миграцию из изменений схемы
npx drizzle-kit migrate    # применить миграции к БД
```

Схема БД описана в `server/src/database/schemas/*.ts` (таблицы: `users`, `likes`,
`comments`, `users_to_comments`, `reading_list`, `books_cache`).

> Для миграций используйте session-пулер (`:5432`) или прямое подключение —
> transaction-пулер Supabase (`:6543`) не поддерживает DDL-миграции.

---

## Документация API

- **Swagger UI (интерактивно):** http://localhost:8080/api/docs
- **OpenAPI-спека:** [`server/openapi.yaml`](server/openapi.yaml)
- **Подробные доки по группам маршрутов:** [`server/docs/`](server/docs/)
  (`auth`, `books`, `comments`, `reading-list`, `profile`).

Базовый префикс — `/api`. Формат ответа единый:

```json
{ "success": true, "message": "...", "data": { } }
```

Защищённые маршруты требуют заголовок `Authorization: Bearer <token>`.

### Обзор маршрутов

| Метод | Путь | Авторизация | Назначение |
|---|---|---|---|
| POST | `/api/auth/register` | — | Запрос регистрации (код на e-mail) |
| POST | `/api/auth/verify-email` | — | Подтверждение e-mail + создание аккаунта |
| POST | `/api/auth/resend-verification` | — | Повторная отправка кода |
| POST | `/api/auth/forgot-password` | — | Код восстановления пароля |
| POST | `/api/auth/reset-password` | — | Сброс пароля по коду |
| POST | `/api/auth/login` | — | Вход, выдача JWT |
| GET | `/api/books` | опц. | Поиск книг |
| GET | `/api/books/:olid` | опц. | Детали книги |
| GET | `/api/books/:olid/comments` | — | Комментарии к книге |
| POST | `/api/books/:olid/comments` | ✔ | Добавить комментарий |
| POST | `/api/books/:olid/like` | ✔ | Переключить лайк |
| PUT | `/api/comments/:id` | ✔ | Редактировать свой комментарий |
| DELETE | `/api/comments/:id` | ✔ | Удалить свой комментарий |
| GET | `/api/reading-list` | ✔ | Список чтения (фильтр/поиск/пагинация) |
| POST | `/api/reading-list` | ✔ | Добавить/обновить статус книги |
| DELETE | `/api/reading-list/:id` | ✔ | Удалить из списка чтения |
| GET | `/api/me` | ✔ | Профиль |
| PUT | `/api/me/login` | ✔ | Сменить логин |
| PUT | `/api/me/password` | ✔ | Сменить пароль |
| GET | `/api/me/books/search` | ✔ | Поиск по своим книгам |
| GET | `/api/me/likes` | ✔ | Понравившиеся книги |
| GET | `/api/me/comments` | ✔ | Комментарии пользователя |

---

## WebSocket

Сервер поднимает Socket.IO на том же порту (`:8080`). Используется для
real-time обновления счётчика лайков книги.

| Событие (клиент → сервер) | Payload | Описание |
|---|---|---|
| `join_book_channel` | `olid` (string) | Подписаться на обновления книги |
| `leave_book_channel` | `olid` (string) | Отписаться |

| Событие (сервер → клиент) | Payload | Описание |
|---|---|---|
| `likes_updated` | `{ book_olid, count }` | Новое число лайков книги |

---

## Порты

| Сервис | Порт |
|---|---|
| Клиент (Vite) | `5173` |
| Сервер (API + WebSocket) | `8080` |
| Redis | `6379` |

---

## Частые проблемы

- **Фронт не достаёт API.** Проверьте `client/.env` → `VITE_API_URL`: он должен
  указывать на порт сервера (`:8080`), а не на `:3000`.
- **Изменения в сервере не применяются.** Контейнер собирается с `COPY . .` без
  hot-reload — пересоберите: `docker compose up -d --build server`.
- **`drizzle-kit migrate` падает / зависает.** Скорее всего используется
  transaction-пулер Supabase (`:6543`). Укажите `MIGRATION_DATABASE_URL` на
  session-пулер (`:5432`) или прямое подключение.
- **Письма не приходят.** Убедитесь, что запущены Redis и `email-worker`, а
  `EMAIL_QUEUE_NAME` одинаков у сервера и воркера.
