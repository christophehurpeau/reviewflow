// `@storybook/addon-vitest` applies the preview annotations itself; the
// stylesheet is loaded here, compiled by vite with the app's own
// postcss/tailwind config. The classes reach the DOM through the
// react-native-css primitives `main.ts` resolves `react-native` to.
import "#/global.css";
