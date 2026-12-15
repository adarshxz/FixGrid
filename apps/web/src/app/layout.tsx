import '@fontsource-variable/inter';
import './globals.css';
import { Providers } from '@/components/providers';
export const metadata = {
  title: 'FixoWise — Repair Smarter. Waste Less.',
  description:
    'Find verified repair shops, compare quotes, and track smartphone and laptop repairs from diagnosis to warranty.',
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if(localStorage.getItem('fixgrid-theme')==='light')document.documentElement.dataset.theme='light'}catch{}",
          }}
        />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
