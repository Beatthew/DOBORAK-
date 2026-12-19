import { useLocation, useParams } from 'react-router-dom';
import { RhythmAlphabet } from '../components/RhythmAlphabet';
import { StickingExercise } from '../components/StickingExercise';
import { TopBar } from '../components/TopBar';
import { ALPHABET_WORKBENCH, findSticking, type Workbench } from '../data/stickings';
import { useI18n } from '../i18n';

/** Egy kiadott kottás gyakorlat (Kézrendek, DROP method) megnyitva: a diák nem látja a tananyag oldalait, ezért saját útvonala van.
 *  A /:id a régi, külön kiadott kézrend: azzal a kézrenddel nyílik meg. */
export function StickingPage({ wb }: { wb: Workbench }) {
  const { pick, text } = useI18n();
  const { id = '' } = useParams();
  const { state } = useLocation() as { state?: { back?: string } };
  return (
    <>
      <TopBar title={text(wb.title)} backTo={state?.back ?? '/'} backLabel={pick('Vissza', 'Back')}>
        {wb.subtitle && <p className="top-sub">{text(wb.subtitle)}</p>}
      </TopBar>
      <main className="page">
        {wb === ALPHABET_WORKBENCH ? <RhythmAlphabet /> : <StickingExercise key={`${wb.id}/${id}`} wb={wb} initial={findSticking(id)} />}
      </main>
    </>
  );
}
