import { ALPHABET } from '../data/rhythmAlphabet';

const W = 98, H = 98, GAP = 13;

/** A Ritmus ABC borítója: a gyakorlat első három betűje kis kártyákon, ahogy a billentyűzetén is állnak. */
export function AlphabetLogo() {
  return (
    <svg className="alphabet-logo" viewBox="-1 -1 322 112" aria-hidden="true">
      {ALPHABET.slice(0, 3).map((a, i) => (
        <g key={a.letter} transform={`translate(${i * (W + GAP)} ${i === 1 ? 0 : 12})`}>
          <rect width={W} height={H} rx="13" fill="#fff" stroke="#000807" strokeWidth="1.6" />
          <text x={W / 2} y="48" textAnchor="middle" fontSize="40" fontWeight="500" fill="#000807">
            {a.letter}
          </text>
          {a.hits.map((hit, k) => {
            const x = 18 + k * 20.7;
            return hit ? <circle key={k} cx={x} cy="74" r="8" fill="#000807" /> : <line key={k} x1={x - 6} x2={x + 6} y1="74" y2="74" stroke="#000807" strokeWidth="2" strokeLinecap="round" />;
          })}
        </g>
      ))}
    </svg>
  );
}
