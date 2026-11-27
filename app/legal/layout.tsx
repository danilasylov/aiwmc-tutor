import Link from 'next/link';
import { LEGAL_VERSION } from '../lib/legal';

export default function LegalLayout({ children }: LayoutProps<'/legal'>) {
  return (
    <div className="legal">
      <header className="legal-head">
        <Link className="legal-mark" href="/">AIWMC-Tutor</Link>
        <Link href="/legal">Документы</Link>
      </header>
      <main className="legal-body">{children}</main>
      <footer className="legal-foot">
        <p>Редакция {LEGAL_VERSION}.</p>
        <p>Словарь <a href="https://www.wikdict.com/">WikDict</a> использует данные английского Викисловаря. Записи произношения предоставляют Викисловарь и <a href="https://lingualibre.org/">Lingua Libre</a> через Викисклад. Лицензия <a href="https://creativecommons.org/licenses/by-sa/3.0/deed.ru">CC BY-SA 3.0</a>.</p>
      </footer>
    </div>
  );
}
