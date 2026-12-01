"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

export function ThemeToggle({ label }: { label: string }) {
  const [light, setLight] = useState(false);
  useEffect(() => {
    const saved = localStorage.getItem("rola-wiki-theme") === "light";
    document.documentElement.dataset.theme = saved ? "light" : "dark";
    setLight(saved);
  }, []);

  return <button className="theme-toggle" aria-label={label} aria-pressed={light} type="button"
    onClick={() => {
      const theme = light ? "dark" : "light";
      document.documentElement.dataset.theme = theme;
      localStorage.setItem("rola-wiki-theme", theme);
      setLight(!light);
    }}>
    {light ? <Moon size={17} /> : <Sun size={17} />}
  </button>;
}
