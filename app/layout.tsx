import './globals.css';
import './runs.css';
import './workspace.css';
import './theme.css';
export const metadata = { title: 'qatt — QA workspace', description: 'Сценарии веб-проверок, запуски и доказательства в одном рабочем пространстве.' };
export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ru"><body>{children}</body></html>;
}
