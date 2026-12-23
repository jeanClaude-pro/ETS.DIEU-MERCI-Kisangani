import { useSyncExternalStore } from "react";
import { onThemeChange, themeState } from "../services/theme";

export const useTheme = () => useSyncExternalStore(onThemeChange, themeState);
