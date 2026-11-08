import './globals.css';
import './runs.css';
import './workspace.css';
export const metadata = { title: 'qatt — Плейбуки', description: 'Рабочее пространство QA' };
export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ru"><body>{children}</body></html>;
}
