import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Значок Next.js («N» и «1 Issue») в углу страницы в dev-режиме — убран по просьбе владельца
  // (2026-09-28): он лежит поверх интерфейса. Ошибки выполнения по-прежнему открывают окно с
  // ошибкой; в production значка не было и нет.
  devIndicators: false,

  experimental: {
    // proxy.ts буферизует тело каждого запроса в памяти для повторного чтения; по умолчанию
    // обрезает на 10 МБ молча (без ошибки клиенту) — загрузка epub до 30 МБ (app/lib/books.ts)
    // обрубалась бы на середине файла. Запас над 30 МБ — на служебные поля multipart.
    proxyClientMaxBodySize: "35mb",
  },

  // Заголовки безопасности здесь, а не только на Caddy: Caddyfile живёт на сервере,
  // не в этом репозитории, и что он реально отдаёт — нельзя проверить, читая код.
  // Next всегда добавляет эти заголовки к каждому ответу независимо от того, что
  // сверху делает Caddy.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // HTTPS всегда — снимает даунгрейд на HTTP даже при опечатке в ссылке.
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          // Запрет встраивания в чужой фрейм — читалка не предназначена для клик-джекинга.
          { key: "X-Frame-Options", value: "DENY" },
          // Браузер не должен угадывать тип содержимого за сервер.
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Полный referrer никуда за пределы сайта не уходит.
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
};

export default nextConfig;
