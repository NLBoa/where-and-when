/** Picks the page from the address. There is no router: every link loads the page it leads to. */
import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './theme.css';
import { demoList } from './demo.ts';
import { HostSetup } from './host/HostSetup.tsx';
import { LibraryPage } from './library/LibraryPage.tsx';
import { Phone } from './phone/Phone.tsx';
import { SetupPage } from './setup/SetupPage.tsx';
import { SoloSetup } from './solo/Solo.tsx';
import { Tv } from './tv/Tv.tsx';

/** "/demo": a list of links, one for each state a screen can be in. */
const Demo = () => (
  <main style={{ padding: 24, fontSize: 32, lineHeight: 1.5 }}>
    <h1 style={{ fontWeight: 400 }}>Every screen, with sample data</h1>
    {demoList.map((d) => (
      <div key={d.name}>
        <a style={{ color: 'var(--ice)' }} href={d.href}>
          {d.name}
        </a>
      </div>
    ))}
  </main>
);

const pages: Record<string, () => ReactNode> = {
  '/tv': Tv,
  '/host': HostSetup,
  '/solo': SoloSetup,
  '/setup': SetupPage,
  '/library': LibraryPage,
  '/demo': Demo,
};

// Everything else is a phone: "/" and "/join?code=SNOW".
const Page = pages[location.pathname.replace(/\/$/, '')] ?? Phone;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Page />
  </StrictMode>,
);
