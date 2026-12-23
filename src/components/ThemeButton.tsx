import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "../hooks/useTheme";
import { nextThemeChoice, setThemeChoice } from "../services/theme";

const CHOICES = {
  system: { icon: Monitor, label: "Thème : comme l'appareil" },
  light: { icon: Sun, label: "Thème : clair" },
  dark: { icon: Moon, label: "Thème : sombre" },
};

export default function ThemeButton({ className = "" }: { className?: string }) {
  const { choice } = useTheme();
  const { icon: Icon, label } = CHOICES[choice];
  const next = nextThemeChoice(choice);
  return (
    <button type="button" className={`ui-icon-btn ${className}`} onClick={() => setThemeChoice(next)}
      title={`${label}. Cliquer pour « ${CHOICES[next].label.replace("Thème : ", "")} »`} aria-label={label}>
      <Icon aria-hidden="true" />
    </button>
  );
}
