import { IconCheck, IconAlertTriangle } from "./icons";

interface StrengthsWeaknessesProps {
  strengths: string[];
  weaknesses: string[];
}

export function StrengthsWeaknesses({ strengths, weaknesses }: StrengthsWeaknessesProps) {
  return (
    <>
      {strengths.length > 0 && (
        <section className="sb-section">
          <div className="sb-section-header">
            <span className="sb-section-title">Strengths</span>
          </div>
          {strengths.map((s, i) => (
            <div key={i} className="sb-narrative-item sb-narrative-strength">
              <IconCheck size={12} />
              <span>{s}</span>
            </div>
          ))}
        </section>
      )}

      {weaknesses.length > 0 && (
        <section className="sb-section">
          <div className="sb-section-header">
            <span className="sb-section-title">Weaknesses</span>
          </div>
          {weaknesses.map((w, i) => (
            <div key={i} className="sb-narrative-item sb-narrative-weakness">
              <IconAlertTriangle size={12} />
              <span>{w}</span>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
