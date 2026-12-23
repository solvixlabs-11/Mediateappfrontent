import React, { memo, useCallback, useMemo } from "react";
import { CustomerCard, type CustomerCardData } from "./CustomerCard";
import { toCustomerCardData, type CustomerRow, type CustomerTab } from "./customerRows";

interface CustomerListRowProps {
  tab: CustomerTab;
  item: CustomerRow;
  /** Must be stable (useCallback): it is part of the memo comparison. */
  onOpen: (card: CustomerCardData) => void;
  onCallPress: (phone: string) => void;
}

/**
 * One row of the customer list. Memoized: a row re-renders only when its own item (or the tab / callbacks)
 * changes, not on every keystroke in the search box or every re-render of the screen. React Query keeps the
 * item objects of unchanged rows identical across re-reads, so a refresh re-renders only the rows that changed.
 */
export const CustomerListRow = memo(function CustomerListRow({ tab, item, onOpen, onCallPress }: CustomerListRowProps) {
  const card = useMemo(() => toCustomerCardData(tab, item), [tab, item]);
  const handlePress = useCallback(() => onOpen(card), [onOpen, card]);
  return <CustomerCard data={card} onPress={handlePress} onCallPress={onCallPress} />;
});
