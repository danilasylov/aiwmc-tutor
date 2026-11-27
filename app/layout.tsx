import type { Metadata, Viewport } from "next";
import "./globals.css";
import Nav from "./components/Nav";
import StudentMirror from "./components/StudentMirror";
import { SITE_NAME } from "./lib/site";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  title: SITE_NAME,
  description: "Библиотека книг на английском с переводом слов по клику и личным списком для изучения",
  applicationName: SITE_NAME,
  appleWebApp: {
    capable: true,
    title: SITE_NAME,
    statusBarStyle: "default",
  },
  // Next 16 выводит mobile-web-app-capable; старым версиям iOS нужен свой метатег.
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbf9f4" },
    { media: "(prefers-color-scheme: dark)", color: "#2b2723" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ru">
      <head>
        {/* Выставляет data-theme синхронно, до первой отрисовки — иначе браузер красит
            страницу по системной теме и только потом, после гидратации, эффект в
            app/lib/theme.ts перекрашивает её в выбранную вручную: на глаз это выглядит
            так, будто ручной выбор темы «слетает» на каждой полной загрузке страницы. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('aiwmc-tutor:theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t;}catch(e){}`,
          }}
        />
      </head>
      <body>
        <StudentMirror>
          <Nav />
          {children}
        </StudentMirror>
      </body>
    </html>
  );
}
