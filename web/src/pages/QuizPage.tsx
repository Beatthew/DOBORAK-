import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { TopBar } from '../components/TopBar';
import { useI18n } from '../i18n';

/** Egy kvíz az órából megnyitva: a diák nem látja a tananyag oldalait, ezért saját útvonala van. */
export function QuizPage({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  const { pick, text } = useI18n();
  const { state } = useLocation() as { state?: { back?: string } };
  return (
    <>
      <TopBar title={text(title)} backTo={state?.back ?? '/'} backLabel={pick('Vissza', 'Back')}>
        <p className="top-sub">{text(sub)}</p>
      </TopBar>
      <main className="page">{children}</main>
    </>
  );
}
