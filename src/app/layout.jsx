import '../styles/global.css';
import { AppProviders } from '../components/AppProviders';
import Navbar from '../components/Navbar';

export const metadata = {
  title: 'AnimeWeb — Global Anime Community',
  description: 'Legal anime metadata, episode discussions, and real-time community chat.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" dir="ltr">
      <body>
        <AppProviders>
          <div className="app-shell">
            <Navbar />
            <main className="app-main">{children}</main>
          </div>
        </AppProviders>
      </body>
    </html>
  );
}
