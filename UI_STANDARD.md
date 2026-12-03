# AutoBot UI Standard

**Status:** Canonical UI standard for this repository  
**Reference:** [OPECLAX.AI ui-sdk web guide](https://github.com/WebSandBox/OPECLAX.AI/blob/main/ui-ask.dev/web.md)

## Required baseline

All new and revised AutoBot interfaces must follow the UI SDK Web Components model described by the reference above. Read that guide before implementing or changing UI components.

- Use `@ui-sdk/web` components for supported interactive patterns: buttons, menus, drawers, tabs, inputs, dialogs, popovers, and related controls.
- Use the documented light-DOM composition: SDK parts wrap native HTML elements; preserve native form semantics.
- Let UI SDK own keyboard navigation, focus management, dismissal, ARIA state, and component state. Do not reimplement those behaviors with parallel click handlers.
- Style SDK parts through documented `data-slot`, state attributes, and CSS variables. Keep AutoBot's dark monochrome visual identity and existing spacing/contrast tokens.
- Keep mobile behavior first-class, including safe-area spacing, touch targets, scroll handling, and reduced-motion preferences.
- Keep status and demo data explicit. Never present placeholder usage or preview activity as real user traffic.

## Runtime and supply-chain policy

- Do not load UI SDK JavaScript or CSS from a runtime CDN.
- Vendor the browser output from the exact pinned release `@ui-sdk/web@0.1.0-beta.23` and `@ui-sdk/core@0.1.0-beta.23` into `site/autobot/vendor/ui-sdk/`.
- The dashboard must reference only local assets: `./vendor/ui-sdk/web.js` and `./vendor/ui-sdk/web.css`.
- Preserve the upstream Apache-2.0 license notices with the vendored assets.
- Update the pinned release deliberately, review its changelog and API docs, then regenerate the local browser folder and re-run the UI and security checks.

## Verification gate

Before a UI change is ready for review:

1. Run Proof HTML and all relevant application tests.
2. Verify no remote runtime script or stylesheet dependency was introduced.
3. Verify the SDK assets resolve locally and custom elements upgrade without console errors.
4. Test keyboard operation, Escape/outside dismissal, focus return, touch behavior, narrow iPhone widths, and reduced motion.
5. Deploy Preview only. Do not merge or publish Production without explicit approval.

## Current adoption

- The workspace header now uses UI SDK Menu.
- The hamburger navigation uses UI SDK Drawer.
- The Recent / Usage / Notifications views use UI SDK Tabs.
- Session recovery actions use UI SDK Button wrappers.
- First rollout is tracked in PR #15; runtime files are locally vendored under `site/autobot/vendor/ui-sdk/`.
