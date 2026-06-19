import { useEffect, useState } from 'react';
import ThemeToggle from './components/ThemeToggle.jsx';
import RepoDiagramPage from './pages/RepoDiagramPage.jsx';

function initialTheme() {
  const saved = window.localStorage.getItem('diagram-theme');
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export default function App() {
  const [theme, setTheme] = useState(initialTheme);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem('diagram-theme', theme);
  }, [theme]);

  return (
    <>
      <ThemeToggle theme={theme} onToggle={() => setTheme((current) => current === 'dark' ? 'light' : 'dark')} />
      <RepoDiagramPage />
    </>
  );
}
