const HEADING_ID = '{{MODULE}}-heading';

export function {{MODULE_PASCAL}}() {
  return (
    <section aria-labelledby={HEADING_ID} className="bg-surface text-body border-subtle border">
      <h2 id={HEADING_ID}>{{MODULE_PASCAL}}</h2>
      <p>This feature is scaffolded. Replace this text with what the feature renders.</p>
    </section>
  );
}
