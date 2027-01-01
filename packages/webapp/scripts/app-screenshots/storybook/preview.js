/* eslint-disable import-x/no-relative-packages -- the app exports nothing, its storybook is read */
import "../../../../app-expo/src/global.css";

// oxlint-disable-next-line import/extensions -- typescript sources, read by vite
export { default } from "../../../../app-expo/.storybook/preview.tsx";
