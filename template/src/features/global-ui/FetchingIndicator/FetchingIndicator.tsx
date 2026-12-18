type FetchingIndicatorProps = {
  isFetching: boolean;
  label?: string;
};

// The one place that draws fetch state (DATA-013). The live region is always rendered and only its text changes,
// so a screen reader announces the change (UI-035) and the page does not move when the text appears (DATA-063).
export function FetchingIndicator({ isFetching, label = 'Loading' }: FetchingIndicatorProps) {
  return (
    <output className="block min-h-6 text-base text-muted">
      {isFetching ? `${label}...` : ''}
    </output>
  );
}
