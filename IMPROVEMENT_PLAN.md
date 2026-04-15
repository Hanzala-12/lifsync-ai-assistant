# IMPROVEMENT PLAN

## 1. Dashboard Layout & Spacing
- **Problem**: Metric cards and recent activity sections have functional but mechanical spacing.
- **Impact**: Feels slightly disjointed or utilitarian rather than "premium SaaS".
- **Solution**: Normalize grid gap values to a strict 16px/24px scale. Increase internal padding of metric cards to `p-6` consistently.
- **Risk Level**: Low (CSS class updates only).

## 2. Empty States & Loading States
- **Problem**: Abrupt transitions or basic text when data is missing (e.g., Vault, Utilities).
- **Impact**: Breaking the immersion of a polished product.
- **Solution**: Implement the new `frontend/components/ui/empty-state.tsx` across all lists (Documents, Items, Fuel, Groceries) with consistent iconography and muted typography.
- **Risk Level**: Low.

## 3. Typography Hierarchy & Micro-Interactions
- **Problem**: Page headers (H1) and section titles (H3) sometimes clash with primary button weights. Table rows lack subtle hover feedback.
- **Impact**: Missed opportunity for premium feel.
- **Solution**: Ensure page headers use `text-3xl font-bold tracking-tight`. Add `hover:bg-muted/50 transition-colors` to list items and table rows. Soften borders from `border-border` to `border-border/60` in cards.
- **Risk Level**: Low-Medium (CSS class updates).

## 4. Upload Component Polish
- **Problem**: The multi-mode upload UI is robust but dense.
- **Impact**: Cognitive load on the user when interacting with the Vault features and file dropzones.
- **Solution**: Refine the visual grouping using soft background tints (`bg-secondary/10` vs `bg-background`). Ensure the Vault checkbox has a clear, isolated bounding box with soft padding.
- **Risk Level**: Medium (Must not break the newly implemented Vault state logic).