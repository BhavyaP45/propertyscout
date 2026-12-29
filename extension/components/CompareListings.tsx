import { useEffect, useState } from "react";
import { MIN_PICKS, gradeChecks, loadTaste, nextQuestion, savePicks, usablePicks, type Pick, type Question, type TasteListing } from "../lib/taste";

export function CompareListings() {
  const [listings, setListings] = useState<TasteListing[] | null>(null);
  const [picks, setPicks] = useState<Pick[]>([]);
  const [question, setQuestion] = useState<Question | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fail = (what: string) => (cause: unknown) => {
    console.error(`[compare] ${what}`, cause);
    setError(what);
  };

  useEffect(() => {
    loadTaste()
      .then((taste) => {
        setListings(taste.listings);
        setPicks(taste.picks);
        setQuestion(nextQuestion(taste.listings, taste.picks));
      })
      .catch(fail("Your picks couldn't be loaded."));
  }, []);

  const answer = async (winner: Pick["winner"]) => {
    if (!question || !listings || saving) return;
    setSaving(true);
    setError(null);
    const side = ({ id, features }: TasteListing) => ({ id, features });
    const updated = [...picks, { a: side(question.a), b: side(question.b), winner, check: question.check, at: Date.now() }];
    try {
      await savePicks(updated);
      setPicks(updated);
      setQuestion(nextQuestion(listings, updated));
    } catch (cause) {
      fail("That pick wasn't saved. Try again.")(cause);
    } finally {
      setSaving(false);
    }
  };

  const download = () => {
    // Addresses are not stored in picks, and listing ids are replaced with numbers.
    const ids = new Map<string, number>();
    const number = (id: string) => ids.get(id) ?? (ids.set(id, ids.size + 1), ids.size);
    const labels = new Map<string, string>();
    const hide = (key: string) => {
      if (!key.startsWith("commute:")) return key;
      if (!labels.has(key)) labels.set(key, `commute:place ${labels.size + 1}`);
      return labels.get(key)!;
    };
    const side = (s: Pick["a"]) => ({ id: String(number(s.id)), features: s.features.map((f) => ({ ...f, key: hide(f.key) })) });
    const data = picks.map((p) => ({ ...p, a: side(p.a), b: side(p.b) }));
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
    link.download = "propertyscout-picks.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  if (!listings) return <p className="text-xs text-rose-600">{error}</p>;

  const newest = [...listings].sort((a, b) => b.savedAt - a.savedAt)[0];
  const usable = newest ? usablePicks(picks, newest.features) : [];
  const decided = usable.filter((p) => p.winner).length;
  const grade = gradeChecks(usable);

  return (
    <section className="space-y-2 border-t border-slate-200 pt-3">
      <h2 className="text-sm font-semibold text-slate-800">Teach it your taste</h2>
      {error && <p className="text-xs text-rose-600">{error}</p>}
      {question ? (
        <>
          <p className="text-xs text-slate-600">Which would you rather live in? Assume the price and the home itself are the same.</p>
          <div className="grid grid-cols-2 gap-2">
            {(["a", "b"] as const).map((side) => (
              <button
                key={`${side}:${question[side].id}`}
                type="button"
                disabled={saving}
                onClick={() => void answer(side)}
                className="rounded-md border border-slate-300 bg-white p-2 text-left text-xs text-slate-700 hover:border-blue-600"
              >
                <span className="mb-1 block font-semibold text-slate-900">{question[side].address}</span>
                {question[side].facts.map((fact) => <span key={fact} className="block">{fact}</span>)}
              </button>
            ))}
          </div>
          <button type="button" disabled={saving} onClick={() => void answer(null)} className="text-xs text-slate-500 hover:text-slate-800">
            Too close to call
          </button>
        </>
      ) : (
        <p className="text-xs text-slate-600">Score more listings to get new questions.</p>
      )}
      <p className="text-xs text-slate-500">
        {decided} picks. {decided < MIN_PICKS ? `Your personal score appears after ${MIN_PICKS}.` : "Your personal score is on."}
        {picks.length > usable.length && ` ${picks.length - usable.length} older picks used different preferences and don't count.`}
      </p>
      {grade.checks > 0 && (
        <p className="text-xs text-slate-500">
          Random check questions guessed right: {grade.learned} of {grade.checks} from your picks, {grade.formula} of {grade.checks} from the standard score.
        </p>
      )}
      {picks.length > 0 && (
        <button type="button" onClick={download} className="text-xs text-blue-700 hover:text-blue-800">Download my picks (no addresses)</button>
      )}
    </section>
  );
}
