import Link from 'next/link';

export default function LegalPage() {
  return (
    <>
      <h1>Документы и права</h1>
      <ul>
        <li><Link href="/legal/terms">Условия использования</Link></li>
        <li><Link href="/legal/privacy">Обработка данных</Link></li>
        <li><Link href="/legal/consent">Согласие на обработку данных</Link></li>
        <li><Link href="/legal/copyright">Права на книги и материалы</Link></li>
      </ul>
    </>
  );
}
