import { TERMS } from "@/lib/terms";

/** The clauses, numbered. The same text where they are read and where they are signed. */
export function TermsText() {
  return TERMS.map(({ title, points }, i) => (
    <section className="card" key={title}>
      <h2 style={{ marginTop: 0 }}>{i + 1}. {title}</h2>
      {points.map((p, j) => <p key={p}>{i + 1}.{j + 1}. {p}</p>)}
    </section>
  ));
}
