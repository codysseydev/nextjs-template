# Global UI components

The catalog of the shared components in `src/features/global-ui/`. Add a row when a component lands there, and remove it when the component goes. Check this list before writing a new primitive.

| Component         | Path                                                             | Use it for                                               | Notes                                                                                                         |
| ----------------- | ---------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Button            | `src/features/global-ui/Button/Button.tsx`                       | Every button and button-styled action.                   | `variant` is `primary` or `secondary`. `type` defaults to `button`, and `className` is merged with `twMerge`. |
| ErrorState        | `src/features/global-ui/ErrorState/ErrorState.tsx`               | A load failure, as a whole page or inside a card or tab. | `variant` is `page` or `inline`. The root is the alert, so a caller adds no other alert.                      |
| FetchingIndicator | `src/features/global-ui/FetchingIndicator/FetchingIndicator.tsx` | The fetch state of a query, drawn in one place.          | The live region always renders and only its text changes, so the page does not shift.                         |
